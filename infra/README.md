# Azure Deployment

This is the intended Azure shape for the hosted SecondBrain hub.

## MVP Resources

- Azure Container Apps: API and worker hosting.
- Azure Container Registry: stores the server image.
- Cosmos DB: persistent memory store.
- Log Analytics: container logs and diagnostics.

## First Deploy Path

1. Create a resource group.
2. Create an Azure Container Registry.
3. Build and push `apps/server/Dockerfile`.
4. Deploy the container to Azure Container Apps.
5. Add Cosmos DB and wire the repository implementation.

## Future Resources

- Azure SignalR Service for live desktop/web updates.
- Notification Hubs or Firebase Cloud Messaging for Android notifications.
- Azure AI Search if semantic memory outgrows Cosmos vector search.
- Key Vault for integration secrets and per-vault encryption material.

