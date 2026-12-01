"""Places one paid check through the CheckID API (v2), waits for its answer and saves the PDF report.

With a test key (ck_test_) it returns the sample report and costs nothing. With a live key it is a real
check, paid with your account's report credits.
"""
import os
import sys
import time
import uuid

import requests

BASE_URL = "https://api.checkid.co.za/api/v2"
# The API terms you accept with each check: https://checkid.co.za/api-documentation/paid-checks
TERMS_VERSION = "2026-12-01-api-v1"
# The published test input for an ID verification (a test key accepts only this ID number).
TEST_ID_NUMBER = "8001015009087"


def call(session, method, path, **kwargs):
    response = session.request(method, f"{BASE_URL}{path}", timeout=60, **kwargs)
    if not response.ok:
        try:
            error = response.json().get("error", {})
        except ValueError:
            error = {}
        raise RuntimeError(f"{response.status_code} {error.get('code', '')}: {error.get('message', response.reason)}")
    return response


def main():
    api_key = os.environ.get("CHECKID_API_KEY")
    if not api_key:
        sys.exit("Set CHECKID_API_KEY (a ck_test_ key to try it for free) before running this example.")
    session = requests.Session()
    session.headers["Authorization"] = f"Bearer {api_key}"

    credits = call(session, "GET", "/credits").json()
    print(f"Balance: {credits['balance']} credits. An ID verification costs {credits['prices']['id_verification']}.")

    # One Idempotency-Key per check. If a run fails before you see the check, run again with
    # IDEMPOTENCY_KEY set to the key printed below: it returns the first check and never charges twice.
    idempotency_key = os.environ.get("IDEMPOTENCY_KEY") or str(uuid.uuid4())
    print(f"Idempotency-Key: {idempotency_key}")
    check = call(session, "POST", "/checks", headers={"Idempotency-Key": idempotency_key}, json={
        "type": "id_verification",
        "id_number": TEST_ID_NUMBER,
        "first_names": "Thabo",
        "surname": "Specimen",
        "consent": True,
        "terms_version": TERMS_VERSION,
    }).json()

    # Most checks answer within 20 seconds; otherwise poll until the check is no longer processing.
    for _ in range(40):
        if check["status"] != "processing":
            break
        time.sleep(3)
        check = call(session, "GET", f"/checks/{check['id']}").json()

    print(f"Check {check['id']}: {check['status']}, outcome {check['outcome']}, {check['credits_charged']} credits.")
    if check["status"] == "processing":
        print(f"Still processing. Read it later with GET /checks/{check['id']}.")
    if check["status"] == "awaiting_name_correction":
        print(f"The names did not match. Send corrected names with POST /checks/{check['id']}/names.")
    if check.get("result"):
        print(check["result"]["summary"]["heading"], "-", check["result"]["summary"]["text"])
    if check.get("pdf_url"):
        pdf = call(session, "GET", f"/checks/{check['id']}/pdf").content
        filename = f"checkid-{check['id']}.pdf"
        with open(filename, "wb") as handle:
            handle.write(pdf)
        print(f"Saved {filename}. The result is kept for 72 hours.")


if __name__ == "__main__":
    try:
        main()
    except RuntimeError as error:
        sys.exit(str(error))
