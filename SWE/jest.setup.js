/**
 * Why: Jest setup file runs before all tests. This is where we configure
 * test environment, mock global objects, and set up test utilities.
 * Currently minimal, but can be extended with mocks, test helpers, etc.
 */

// Why: Increase timeout for database operations which may take longer
jest.setTimeout(10000);

