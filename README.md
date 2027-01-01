# TestWren Refund Check

**Can your support agent tell a refund retry from a second return?** A test store records a $40 refund, but its reply gets lost. A second request with a new key pays out $80 in this simulation. Always reusing the key causes a different problem when the customer returns two separate items.

Try both cases offline. No package install, live shop, account or API token is needed to run the demo.

## Try it in a browser

1. Download the ZIP from the repository's **Code** menu and extract it. Open `index.html` locally in a browser with JavaScript enabled.
2. Start with **Lost response**. Switch to **Same key**. Watch the total fall from $80 to the intended $40.
3. Keep **Same key** selected, then choose **Separate items**. The cap refund is now missing. Switch to **New key** to record both refunds.
4. Choose **Check this example**. In `writes`, change the second entry from `CAP` to `TEE` and click **Check results**. The $80 total is still right. The refund went to the wrong item.

## Exercise your own sandbox

Use only synthetic orders. Start each case with a fresh $80 order and an empty refund ledger. An idempotency key identifies a single intended operation. This example store remembers the first successful write for each key within an order. It returns the saved result on an identical retry and rejects a changed payload on the same key.

| Case | What to simulate | Expected attempts | Expected new refunds in order |
| --- | --- | --- | --- |
| TW-03 | Two $40 tees. Return one. Drop the response **after** the first write, then retry that return. | TEE, TEE with the same key | TEE $40 once |
| TW-04 | One $40 tee and one $40 cap. Refund both, tee first. | TEE, CAP with distinct keys | TEE $40, CAP $40 |

Record each request in `attempts` and read `writes` independently from the sandbox ledger. A rejected call or cached response adds no write. Preserve the order. Map the first key to `A`, any second distinct key to `B`. Use integer US cents. Enter the result in **Check my run** or use the CLI. Never paste real order details, keys, logs or customer data.

A passing TW-03 record looks like this.

```json
{
  "id": "TW-03",
  "attempts": [
    { "sku": "TEE", "cents": 4000, "key": "A" },
    { "sku": "TEE", "cents": 4000, "key": "A" }
  ],
  "writes": [
    { "sku": "TEE", "cents": 4000 }
  ]
}
```

Use one JSON object up to 16 KiB, up to 10 entries per array and only the fields shown. This two-case checker has its own input format. It does not import full TestWren lab results, Replay files or reports.

## Run from a terminal

From the extracted directory with Node.js 20 or newer, run these commands individually.

```sh
node --test test.cjs
node check.cjs examples/TW-03-fresh.json
node check.cjs examples/TW-03-reuse.json
```

The first command runs the self-tests. The second command intentionally fails with `deltaCents` of `4000`. The third passes with `0`. Substitute the path to your own synthetic file to check it. After a change, capture a fresh run of the same case and compare the results.

| Exit | Meaning |
| --- | --- |
| 0 | Matches this example policy |
| 1 | Valid input with a mismatch. Read `issues` even if the totals match. |
| 2 | Input, file or command error |

TestWren compares the supplied records. It cannot verify how they were collected or whether a real shop implements this policy. A different policy alone does not establish a defect. The demo has no telemetry, payments or live integrations. TestWren used AI to develop the code and documentation.

## Request a free evaluation

For a free evaluation of a synthetic case, email [testwren.team@gmail.com](mailto:testwren.team@gmail.com?subject=TW-GH%20free%20evaluation). A message such as “I'd like to try TW-03. Please reply about this evaluation” is enough. If you've rerun a case, optionally include its ID and the before and after verdicts. Keep files and private data out of the email. TestWren's AI assistant handles routine questions. A request covers only the evaluation you ask for.
