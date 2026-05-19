
async function sleep(ms: number) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

async function getAllEmployeesDB() {
  // Simulate DB latency
  await sleep(50);
  return [
    { id: "1", name: "Alice" },
    { id: "2", name: "Bob" },
    { id: "3", name: "Charlie" }
  ];
}

let cachedEmployees: any[] | null = null;
let lastFetchTime = 0;
const CACHE_TTL = 300000; // 5 minutes

async function getAllEmployeesCached() {
  const now = Date.now();
  if (cachedEmployees && (now - lastFetchTime < CACHE_TTL)) {
    return cachedEmployees;
  }
  cachedEmployees = await getAllEmployeesDB();
  lastFetchTime = now;
  return cachedEmployees;
}

async function runBenchmark() {
  const iterations = 10;

  console.log(`Running benchmark with ${iterations} iterations...`);

  // Baseline: No caching
  console.time("Baseline (No Cache)");
  for (let i = 0; i < iterations; i++) {
    await getAllEmployeesDB();
  }
  console.timeEnd("Baseline (No Cache)");

  // Optimized: With caching
  console.time("Optimized (With Cache)");
  for (let i = 0; i < iterations; i++) {
    await getAllEmployeesCached();
  }
  console.timeEnd("Optimized (With Cache)");
}

runBenchmark().catch(console.error);
