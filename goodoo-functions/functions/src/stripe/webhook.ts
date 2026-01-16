import { onRequest } from "firebase-functions/v2/https";
import * as logger from "firebase-functions/logger";
import { FieldValue, getFirestore, Timestamp } from "firebase-admin/firestore";
import { Stripe } from "stripe";
import { defineSecret } from "firebase-functions/params";

const stripeApiKey = defineSecret("STRIPE_API_KEY");
const stripeWebhookSecret = defineSecret("STRIPE_WEBHOOK_SECRET");

const getStripeClient = () =>
  new Stripe(stripeApiKey.value(), { apiVersion: "2025-07-30.basil" });

export const stripeWebhook = onRequest(
  { secrets: [stripeApiKey, stripeWebhookSecret], minInstances: 1, memory: "1GiB" },
  async (req, res) => {
    const stripe = getStripeClient();
    const sig = req.headers["stripe-signature"];

    if (!sig) {
      res.status(400).send("Webhook Error: No signature");
      return;
    }

    let event: Stripe.Event;

    try {
      event = stripe.webhooks.constructEvent(
        req.rawBody,
        sig,
        stripeWebhookSecret.value(),
      );
    } catch (err: any) {
      res.status(400).send(`Webhook Error: ${err.message}`);
      return;
    }

    const db = getFirestore();
    const eventType = event.type;
    logger.info(`Processing Stripe webhook event: ${eventType}`, { eventId: event.id });

    try {
      switch (eventType) {
        case "checkout.session.completed": {
          const session = event.data.object as Stripe.Checkout.Session;
          logger.info(`Checkout session ${session.id} completed.`);

          const firebaseUID = session.metadata?.firebaseUID;
          const organizationId = session.metadata?.organizationId;
          const stripeSubscriptionId = session.subscription as string;

          if (!firebaseUID || !organizationId || !stripeSubscriptionId) {
            logger.error(
              `Checkout session ${session.id} is missing firebaseUID, organizationId, or subscription ID.`,
            );
            break;
          }

          const stripe = getStripeClient();
          const subscription = await stripe.subscriptions.retrieve(
            stripeSubscriptionId,
          );
          const priceId = subscription.items.data[0].price.id;

          const plansQuery = await db.collection("Plans").where(
            "stripePriceId",
            "==",
            priceId,
          ).limit(1).get();
          if (plansQuery.empty) {
            logger.error(`No plan found with Stripe Price ID: ${priceId}`);
            break;
          }
          const planDoc = plansQuery.docs[0];
          const planData = planDoc.data();

          // Update the organization with subscription details
          const organizationRef = db.collection("Organizations").doc(organizationId);
          await organizationRef.update({
            "subscription.id": subscription.id,
            "subscription.planId": planDoc.id,
            "subscription.priceId": priceId,
            "subscription.status": subscription.status,
            "subscription.credits": planData.credits || 0,
            "subscription.maxCredits": planData.credits || 0,
            "subscription.current_period_end": new Date(
              (subscription as any).current_period_end * 1000,
            ),
            type: "paid",
            status: "active", // Update status from pending_payment to active
            "metadata.updatedAt": FieldValue.serverTimestamp(),
          });

          logger.info(
            `Successfully provisioned subscription ${subscription.id} for organization ${organizationId}.`,
          );
          break;
        }
        case "customer.subscription.created": {
          const subscription = event.data.object as Stripe.Subscription;
          logger.info(`Subscription ${subscription.id} created.`);

          const customerId = subscription.customer as string;
          const priceId = subscription.items.data[0].price.id;

          // Find organization by Stripe customer ID
          const organizationsQuery = await db.collection("Organizations").where(
            "stripeCustomerId",
            "==",
            customerId,
          ).limit(1).get();
          if (organizationsQuery.empty) {
            logger.error(
              `No organization found with Stripe Customer ID: ${customerId} for subscription ${subscription.id}`,
            );
            break;
          }
          const organizationDoc = organizationsQuery.docs[0];
          const organizationRef = organizationDoc.ref;

          const plansQuery = await db.collection("Plans").where(
            "stripePriceId",
            "==",
            priceId,
          ).limit(1).get();
          if (plansQuery.empty) {
            logger.error(`No plan found with Stripe Price ID: ${priceId}`);
            break;
          }
          const planDoc = plansQuery.docs[0];
          const planData = planDoc.data();

          await organizationRef.update({
            "subscription.id": subscription.id,
            "subscription.planId": planDoc.id,
            "subscription.priceId": priceId,
            "subscription.status": subscription.status,
            "subscription.credits": planData.credits || 0,
            "subscription.maxCredits": planData.credits || 0,
            "subscription.current_period_end": new Date(
              (subscription as any).current_period_end * 1000,
            ),
            type: "paid",
            status: "active",
            "metadata.updatedAt": FieldValue.serverTimestamp(),
          });

          logger.info(
            `Successfully updated subscription ${subscription.id} for organization ${organizationDoc.id} from customer.subscription.created event.`,
          );
          break;
        }
        case "invoice.paid": {
          const invoice = event.data.object as Stripe.Invoice;

          // Handle credit reset/provisioning on payment
          const isSubscriptionInvoice = (invoice as any).subscription !== null;

          if (isSubscriptionInvoice && invoice.status === "paid") {
            const customerId = invoice.customer as string;
            const organizationQuery = await db.collection("Organizations").where(
              "stripeCustomerId",
              "==",
              customerId,
            ).limit(1).get();

            if (organizationQuery.empty) {
              logger.warn(`invoice.paid: No organization found for customer ${customerId}`);
              break;
            }
            const organizationDoc = organizationQuery.docs[0];
            const organizationData = organizationDoc.data();
            logger.info(`invoice.paid: Found organization ${organizationDoc.id} for customer ${customerId}`, {
              currentCredits: organizationData?.subscription?.credits,
              currentPlanId: organizationData?.subscription?.planId
            });

            // ALWAYS get the plan from the Stripe invoice's priceId to ensure we use the plan they paid for
            const priceId = (invoice.lines.data[0] as any)?.price?.id || (invoice.lines.data[0] as any)?.plan?.id || (invoice.lines.data[0] as any)?.pricing?.price_details?.price;
            logger.info(`invoice.paid: Looking up plan from invoice priceId: ${priceId}`);

            let planId: string | undefined;
            let credits = 0;

            if (priceId) {
              const plansQuery = await db.collection("Plans").where(
                "stripePriceId",
                "==",
                priceId,
              ).limit(1).get();

              if (!plansQuery.empty) {
                const planDoc = plansQuery.docs[0];
                planId = planDoc.id;
                credits = planDoc.data()?.credits || 0;
                logger.info(`invoice.paid: Found plan ${planId} with ${credits} credits for priceId ${priceId}`);
              } else {
                logger.warn(`invoice.paid: No plan found in Firestore for priceId ${priceId}`);
                // Fallback to organization's current plan if priceId lookup fails
                planId = organizationData?.subscription?.planId;
                if (planId) {
                  const planDoc = await db.collection("Plans").doc(planId).get();
                  if (planDoc.exists) {
                    credits = planDoc.data()?.credits || 0;
                    logger.info(`invoice.paid: Fallback to org planId ${planId} with ${credits} credits`);
                  }
                }
              }
            } else {
              logger.warn(`invoice.paid: No priceId found in invoice lines, falling back to org planId`);
              planId = organizationData?.subscription?.planId;
              if (planId) {
                const planDoc = await db.collection("Plans").doc(planId).get();
                if (planDoc.exists) {
                  credits = planDoc.data()?.credits || 0;
                  logger.info(`invoice.paid: Fallback org plan ${planId} with ${credits} credits`);
                }
              }
            }

            if (planId && credits > 0) {
              const updatePayload = {
                "subscription.planId": planId,
                "subscription.credits": credits,
                "subscription.maxCredits": credits,
                type: "paid",
                status: "active",
                "metadata.updatedAt": FieldValue.serverTimestamp(),
              };
              logger.info(`invoice.paid: Updating organization ${organizationDoc.id} with payload:`, updatePayload);
              await organizationDoc.ref.update(updatePayload);
              logger.info(
                `Successfully provisioned ${credits} credits for organization ${organizationDoc.id} on invoice.paid.`,
              );
            } else {
              logger.error(`invoice.paid: Failed to provision credits. planId: ${planId}, credits: ${credits}`);
            }
          }

          // Log billing info regardless of reason
          if (invoice.id && invoice.customer) {
            const customerId = invoice.customer as string;
            const organizationQuery = await db.collection("Organizations").where(
              "stripeCustomerId",
              "==",
              customerId,
            ).limit(1).get();
            if (!organizationQuery.empty) {
              const organizationDoc = organizationQuery.docs[0];
              await organizationDoc.ref.collection("Billings").doc(invoice.id).set({
                invoiceId: invoice.id,
                created: new Date(invoice.created * 1000),
                amountPaid: invoice.amount_paid,
                status: invoice.status,
                invoicePdfUrl: invoice.invoice_pdf,
              });
            }
          }
          break;
        }
        case "customer.subscription.updated": {
          const subscription = event.data.object as Stripe.Subscription;
          const customerId = subscription.customer as string;
          const organizationQuery = await db.collection("Organizations").where(
            "stripeCustomerId",
            "==",
            customerId,
          ).limit(1).get();

          if (organizationQuery.empty) break;
          const organizationDoc = organizationQuery.docs[0];

          const updateData: any = {
            "subscription.status": subscription.status,
            "subscription.current_period_end": new Date(
              (subscription as any).current_period_end * 1000,
            ),
            type: "paid",
            status: "active",
            "metadata.updatedAt": FieldValue.serverTimestamp(),
          };

          // Check if the plan was changed
          if (
            event.data.previous_attributes &&
            (event.data.previous_attributes as any).items
          ) {
            const newPriceId = subscription.items.data[0].price.id;
            const oldPriceId =
              (event.data.previous_attributes as any).items.data[0].price.id;

            if (newPriceId !== oldPriceId) {
              // Plan has changed, fetch both plans to compare
              const newPlanQuery = await db.collection("Plans").where(
                "stripePriceId",
                "==",
                newPriceId,
              ).limit(1).get();
              const oldPlanQuery = await db.collection("Plans").where(
                "stripePriceId",
                "==",
                oldPriceId,
              ).limit(1).get();

              if (!newPlanQuery.empty && !oldPlanQuery.empty) {
                const newPlan = newPlanQuery.docs[0].data();
                const oldPlan = oldPlanQuery.docs[0].data();

                updateData["subscription.planId"] = newPlanQuery.docs[0].id;
                updateData["subscription.priceId"] = newPriceId;
                updateData["subscription.id"] = subscription.id;
                updateData["subscription.maxCredits"] = newPlan.credits || 0;

                // If it's an upgrade, add the difference in credits
                if (newPlan.credits > oldPlan.credits) {
                  const creditDifference = newPlan.credits - oldPlan.credits;
                  updateData["subscription.credits"] = FieldValue.increment(
                    creditDifference,
                  );
                  logger.info(
                    `Organization ${organizationDoc.id} upgraded plan. Adding ${creditDifference} credits.`,
                  );
                }
                // If it's a downgrade, credits will be reset on next cycle by `invoice.paid`
              }
            }
          }
          await organizationDoc.ref.update(updateData);
          break;
        }
        case "customer.subscription.deleted": {
          const subscription = event.data.object as Stripe.Subscription;
          const customerId = subscription.customer as string;
          const organizationQuery = await db.collection("Organizations").where(
            "stripeCustomerId",
            "==",
            customerId,
          ).limit(1).get();

          if (organizationQuery.empty) break;
          const organizationDoc = organizationQuery.docs[0];

          // Downgrade the organization to the default free plan
          const settingsDoc = await db.collection("Global").doc(
            "billing-settings",
          ).get();
          const defaultPlanId = settingsDoc.data()?.defaultPlanId;

          if (!defaultPlanId) {
            logger.error("No default plan configured. Cannot downgrade organization.");
            break;
          }

          const planDoc = await db.collection("Plans").doc(defaultPlanId).get();
          if (!planDoc.exists) {
            logger.error(
              `Default plan ${defaultPlanId} not found. Cannot downgrade organization.`,
            );
            break;
          }
          const freePlanData = planDoc.data();

          // Set the next refill date for 30 days in the future
          const nextRefillDate = new Date();
          nextRefillDate.setDate(nextRefillDate.getDate() + 30);

          await organizationDoc.ref.update({
            type: "free",
            "subscription.id": null,
            "subscription.planId": defaultPlanId,
            "subscription.priceId": null,
            "subscription.status": subscription.status, // e.g., 'canceled'
            "subscription.credits": freePlanData?.credits || 0,
            "subscription.maxCredits": freePlanData?.credits || 0,
            "subscription.current_period_end": null,
            "subscription.nextCreditRefill": Timestamp.fromDate(nextRefillDate),
            "metadata.updatedAt": FieldValue.serverTimestamp(),
          });

          logger.info(
            `Organization ${organizationDoc.id} subscription canceled. Downgraded to free plan ${defaultPlanId}.`,
          );
          break;
        }
      }
      res.status(200).send();
    } catch (error) {
      logger.error("Error handling webhook:", error);
      res.status(500).send("Internal Server Error");
    }
  },
);
