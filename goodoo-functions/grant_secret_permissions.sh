#!/bin/bash
# Script for project admin to grant Secret Manager permissions
# Run this as a project owner/admin

PROJECT_ID="knowcap-ai"
USER_EMAIL="abdelaziz.farid6@gmail.com"
SERVICE_ACCOUNT="555698170996-compute@developer.gserviceaccount.com"

echo "=== Granting Secret Manager Admin role to user ==="
gcloud projects add-iam-policy-binding "$PROJECT_ID" \
  --member="user:$USER_EMAIL" \
  --role="roles/secretmanager.admin"

echo ""
echo "=== Granting Cloud Functions service account access to all secrets ==="
SECRETS=(
  "GENKIT_API_KEY"
  "GOOGLE_CLIENT_ID"
  "GOOGLE_CLIENT_SECRET"
  "MICROSOFT_CLIENT_ID"
  "MICROSOFT_CLIENT_SECRET"
  "OPENAI_API_KEY"
  "RECALL_API_KEY"
  "RECALL_WEBHOOK_SECRET"
  "SENDGRID_API_KEY"
  "STRIPE_API_KEY"
  "STRIPE_WEBHOOK_SECRET"
  "ZOHO_ZEPTOMAIL_API_KEY"
)

for SECRET in "${SECRETS[@]}"; do
  echo "Granting access to $SECRET..."
  gcloud secrets add-iam-policy-binding "$SECRET" \
    --project="$PROJECT_ID" \
    --member="serviceAccount:$SERVICE_ACCOUNT" \
    --role="roles/secretmanager.secretAccessor" || echo "Failed for $SECRET"
done

echo ""
echo "=== Done ==="
