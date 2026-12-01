# Paid checks (API v2)

These examples place one paid check through the CheckID API, wait for its answer, print the outcome and save the PDF report.

Paid checks are the same checks as the website (Home Affairs ID verification, Marital Status, Enhanced ID, director and company, vehicle, bank account and sanctions screening). They are paid with your account's report credits at the website's price. ID number validation (`/api/v1`) stays free and unchanged.

Full reference: [Paid checks API](https://checkid.co.za/api-documentation/paid-checks) and the [Swagger API reference](https://api.checkid.co.za/index.html).

## Run the examples

Try them first with a test key (`ck_test_`). A test key spends no credits and checks nothing: sent a check's published test input, it answers with that check's sample report, marked SAMPLE.

```bash
cd paid-checks
export CHECKID_API_KEY="ck_test_..."

# Node.js 18+
node paid-check.js

# Python 3.8+ with requests
pip install requests
python paid_check.py
```

Each example:

1. Reads your balance and prices with `GET /credits`.
2. Places an ID verification with `POST /checks`, an `Idempotency-Key` header, `"consent": true` and the API terms version.
3. Polls `GET /checks/{id}` while the status is `processing`.
4. Prints the outcome and the report summary, then saves the PDF from `GET /checks/{id}/pdf` when the check has a report.

With a live key the same request runs a real, paid check on the ID number and names you send. Replace the test values with your own, and only check a person with their consent or another lawful basis.

## cURL

```bash
# Make one key per check and keep it: a retry of this request reuses it.
IDEMPOTENCY_KEY=$(uuidgen)
curl -X POST https://api.checkid.co.za/api/v2/checks \
  -H "Authorization: Bearer ${CHECKID_API_KEY}" \
  -H "Idempotency-Key: ${IDEMPOTENCY_KEY}" \
  -H "Content-Type: application/json" \
  -d '{
    "type": "id_verification",
    "id_number": "8001015009087",
    "first_names": "Thabo",
    "surname": "Specimen",
    "consent": true,
    "terms_version": "2026-12-01-api-v1"
  }'
```

A retry with the same `Idempotency-Key` returns the first check and never charges twice. Use a new key for each new check. The scripts print the key they send: if a run fails before it shows the check, run it again with `IDEMPOTENCY_KEY` set to that key.

## Test inputs

A test key accepts only these inputs. A valid request with any other input answers `400 test_key`.

| Check (`type`) | Test input |
|---|---|
| `id_verification`, `marital_status`, `enhanced_id`, `director` | `id_number` `8001015009087` |
| `company` | `registration_number` `2019/123456/07` |
| `vehicle` | `registration_number` `SAMPLE1GP` |
| `bank_account` | `account_number` `62000001234` |
| `sanctions_screening` | `entity` `person`, `first_names` `Jane`, `surname` `Example` |

Each check also has its own required fields (for example `purpose`). The [Paid checks API](https://checkid.co.za/api-documentation/paid-checks) page lists them.

## Results

- A completed check is charged whatever it finds. A check that could not be completed is refunded (`status` `refunded`, `credits_charged` `0`).
- The result and PDF are kept encrypted for 72 hours, then deleted. `DELETE /checks/{id}` deletes them sooner.
- Errors answer `{ "error": { "code": "...", "message": "..." } }`. Common ones: `402 insufficient_credits`, `409 idempotency_conflict`, `429 limit_reached` (an account places up to 100 paid checks in any 24 hours unless we agree another cap).
