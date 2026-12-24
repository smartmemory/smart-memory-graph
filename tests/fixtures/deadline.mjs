// A page that loops forever keeps its browser, and closing it then waits forever. Killing the test runner does not
// reach the process of the test file, so each browser test file ends itself. Playwright kills its browser on exit.
const limit = Number(process.env.BROWSER_TEST_DEADLINE_MS) || 240_000;

setTimeout(() => {
  console.error(`browser test still running after ${limit} ms: stopped`);
  process.exit(1);
}, limit).unref();
