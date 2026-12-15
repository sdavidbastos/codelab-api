// The burst test runs the API as deployed: the R2 reconciler on, with a short period so a
// closed tab is noticed quickly. Read by validateEnvironment when AppModule is imported.
process.env.EVALUATION_RECONCILER_MS ??= '1000';
