// Places one paid check through the CheckID API (v2), waits for its answer and saves the PDF report.
// With a test key (ck_test_) it returns the sample report and costs nothing. With a live key it is a real check,
// paid with your account's report credits.
const { randomUUID } = require("node:crypto");
const { writeFile } = require("node:fs/promises");

const BASE_URL = "https://api.checkid.co.za/api/v2";
// The API terms you accept with each check: https://checkid.co.za/api-documentation/paid-checks
const TERMS_VERSION = "2026-12-01-api-v1";
// The published test input for an ID verification (a test key accepts only this ID number).
const TEST_ID_NUMBER = "8001015009087";

const apiKey = process.env.CHECKID_API_KEY;
if (!apiKey) {
  console.error("Set CHECKID_API_KEY (a ck_test_ key to try it for free) before running this example.");
  process.exit(1);
}
const headers = { Authorization: `Bearer ${apiKey}` };

async function call(path, init = {}) {
  const response = await fetch(`${BASE_URL}${path}`, { ...init, headers: { ...headers, ...init.headers } });
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new Error(`${response.status} ${body.error?.code ?? ""}: ${body.error?.message ?? response.statusText}`);
  }
  return response;
}

async function main() {
  const credits = await (await call("/credits")).json();
  console.log(`Balance: ${credits.balance} credits. An ID verification costs ${credits.prices.id_verification}.`);

  // One Idempotency-Key per check. If a run fails before you see the check, run again with
  // IDEMPOTENCY_KEY set to the key printed below: it returns the first check and never charges twice.
  const idempotencyKey = process.env.IDEMPOTENCY_KEY || randomUUID();
  console.log(`Idempotency-Key: ${idempotencyKey}`);
  let check = await (await call("/checks", {
    method: "POST",
    headers: { "Content-Type": "application/json", "Idempotency-Key": idempotencyKey },
    body: JSON.stringify({
      type: "id_verification",
      id_number: TEST_ID_NUMBER,
      first_names: "Thabo",
      surname: "Specimen",
      consent: true,
      terms_version: TERMS_VERSION,
    }),
  })).json();

  // Most checks answer within 20 seconds; otherwise poll until the check is no longer processing.
  for (let attempt = 0; check.status === "processing" && attempt < 40; attempt += 1) {
    await new Promise(resolve => setTimeout(resolve, 3000));
    check = await (await call(`/checks/${check.id}`)).json();
  }

  console.log(`Check ${check.id}: ${check.status}, outcome ${check.outcome}, ${check.credits_charged} credits.`);
  if (check.status === "processing") console.log(`Still processing. Read it later with GET /checks/${check.id}.`);
  if (check.status === "awaiting_name_correction") console.log(`The names did not match. Send corrected names with POST /checks/${check.id}/names.`);
  if (check.result) console.log(check.result.summary.heading, "-", check.result.summary.text);
  if (check.pdf_url) {
    const pdf = Buffer.from(await (await call(`/checks/${check.id}/pdf`)).arrayBuffer());
    await writeFile(`checkid-${check.id}.pdf`, pdf);
    console.log(`Saved checkid-${check.id}.pdf. The result is kept for 72 hours.`);
  }
}

main().catch(error => {
  console.error(error.message);
  process.exit(1);
});
