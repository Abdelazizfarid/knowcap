#!/bin/bash
# Script for project admin to grant Cloud Functions Admin role
# Run this as a project owner/admin

PROJECT_ID="knowcap-ai"
USER_EMAIL="abdelaziz.farid6@gmail.com"

echo "=== Granting Cloud Functions Admin role to user ==="
gcloud projects add-iam-policy-binding "$PROJECT_ID" \
  --member="user:$USER_EMAIL" \
  --role="roles/cloudfunctions.admin"

echo ""
echo "=== Also granting Secret Manager Admin (if not already granted) ==="
gcloud projects add-iam-policy-binding "$PROJECT_ID" \
  --member="user:$USER_EMAIL" \
  --role="roles/secretmanager.admin"

echo ""
echo "=== Done ==="
echo "User can now deploy Firebase Functions"
