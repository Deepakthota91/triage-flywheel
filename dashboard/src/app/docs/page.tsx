import fs from "fs";
import path from "path";
import { parse as parseYaml } from "yaml";
import { PublicShell } from "@/site/public-shell";

interface OpenApiSpec {
  info?: { title?: string; version?: string; description?: string };
  paths?: Record<
    string,
    Record<
      string,
      {
        summary?: string;
        operationId?: string;
        responses?: Record<string, { description?: string }>;
      }
    >
  >;
}

function loadOpenApiSpec(): OpenApiSpec {
  const candidates = [
    path.resolve(process.cwd(), "../openapi.yaml"),
    path.resolve(process.cwd(), "openapi.yaml"),
  ];
  for (const p of candidates) {
    if (fs.existsSync(p)) {
      const raw = fs.readFileSync(p, "utf8");
      return parseYaml(raw) as OpenApiSpec;
    }
  }
  return { paths: {} };
}

export default function DocsPage() {
  const spec = loadOpenApiSpec();
  const pathEntries = Object.entries(spec.paths ?? {});

  return (
    <PublicShell>
      <div className="max-w-[82ch] space-y-12 py-14">
        <header className="space-y-3 border-b border-[var(--rule)] pb-6">
          <h1 className="text-[32px] font-semibold tracking-tight">
            API documentation
          </h1>
          <p className="text-[18px] text-[var(--text-muted)]">
            Versioned under <code className="text-[14px]">/v1</code>. Send
            customer tickets from your channels, retrieve verified answers, and
            verify signed webhook deliveries.
          </p>
        </header>

        <section className="space-y-4">
          <h2 className="text-[24px] font-semibold">Quickstart</h2>
          <p className="text-[15px] text-[var(--text-muted)]">
            Authenticate requests with{" "}
            <code className="text-[13px]">Authorization: Bearer tf_live_EXAMPLE_NOT_A_KEY</code>.
            Include an <code className="text-[13px]">Idempotency-Key</code>{" "}
            header on <code className="text-[13px]">POST /v1/tickets</code> to
            safely retry submissions.
          </p>

          <div className="space-y-4">
            <div>
              <h3 className="mb-2 text-[14px] font-semibold">curl</h3>
              <pre className="overflow-x-auto rounded-[var(--radius-table)] border border-[var(--rule)] bg-[var(--surface)] p-4 text-[13px] font-mono">
{`curl -X POST https://api.triage-flywheel.example/v1/tickets \\
  -H "Authorization: Bearer tf_live_EXAMPLE_NOT_A_KEY" \\
  -H "Content-Type: application/json" \\
  -H "Idempotency-Key: req-1001" \\
  -d '{
    "external_id": "chan-4821",
    "customer_ref": "cust_891",
    "subject": "Late fee waiver question",
    "body": "Can I waive the late fee on my water bill?",
    "channel": "web"
  }'`}
              </pre>
            </div>

            <div>
              <h3 className="mb-2 text-[14px] font-semibold">Python</h3>
              <pre className="overflow-x-auto rounded-[var(--radius-table)] border border-[var(--rule)] bg-[var(--surface)] p-4 text-[13px] font-mono">
{`import requests

resp = requests.post(
    "https://api.triage-flywheel.example/v1/tickets",
    headers={
        "Authorization": "Bearer tf_live_EXAMPLE_NOT_A_KEY",
        "Idempotency-Key": "req-1001",
    },
    json={
        "external_id": "chan-4821",
        "customer_ref": "cust_891",
        "subject": "Late fee waiver question",
        "body": "Can I waive the late fee on my water bill?",
        "channel": "web",
    },
    timeout=10,
)
print(resp.status_code, resp.json())`}
              </pre>
            </div>

            <div>
              <h3 className="mb-2 text-[14px] font-semibold">JavaScript</h3>
              <pre className="overflow-x-auto rounded-[var(--radius-table)] border border-[var(--rule)] bg-[var(--surface)] p-4 text-[13px] font-mono">
{`const res = await fetch("https://api.triage-flywheel.example/v1/tickets", {
  method: "POST",
  headers: {
    "Authorization": "Bearer tf_live_EXAMPLE_NOT_A_KEY",
    "Content-Type": "application/json",
    "Idempotency-Key": "req-1001",
  },
  body: JSON.stringify({
    external_id: "chan-4821",
    customer_ref: "cust_891",
    subject: "Late fee waiver question",
    body: "Can I waive the late fee on my water bill?",
    channel: "web",
  }),
});
const data = await res.json();`}
              </pre>
            </div>
          </div>
        </section>

        <section className="space-y-4 border-t border-[var(--rule)] pt-8">
          <h2 className="text-[24px] font-semibold">Webhook verification</h2>
          <p className="text-[15px] text-[var(--text-muted)]">
            Every webhook includes{" "}
            <code className="text-[13px]">
              X-TF-Signature: t=&lt;unix&gt;,v1=&lt;hmac&gt;
            </code>
            . Verify the HMAC-SHA256 digest of{" "}
            <code className="text-[13px]">&quot;{"{t}.{raw_body}"}&quot;</code>{" "}
            and reject timestamps older than 300 seconds.
          </p>
          <pre className="overflow-x-auto rounded-[var(--radius-table)] border border-[var(--rule)] bg-[var(--surface)] p-4 text-[13px] font-mono">
{`import hmac, hashlib, time

def verify_signature(secret: str, header: str, raw_body: bytes) -> bool:
    parts = dict(kv.split("=", 1) for kv in header.split(","))
    ts = int(parts["t"])
    if abs(time.time() - ts) > 300:
        return False
    signed = f"{ts}.".encode() + raw_body
    expected = hmac.new(secret.encode(), signed, hashlib.sha256).hexdigest()
    return hmac.compare_digest(expected, parts["v1"])`}
          </pre>
        </section>

        <section className="space-y-4 border-t border-[var(--rule)] pt-8">
          <h2 className="text-[24px] font-semibold">
            OpenAPI endpoint reference
          </h2>
          <div className="overflow-x-auto rounded-[var(--radius-table)] border border-[var(--rule)]">
            <table className="w-full border-collapse text-left text-[14px]">
              <thead className="border-b border-[var(--rule)] bg-[var(--surface)] text-[13px] font-semibold text-[var(--text-muted)]">
                <tr>
                  <th scope="col" className="px-4 py-3">Method</th>
                  <th scope="col" className="px-4 py-3">Path</th>
                  <th scope="col" className="px-4 py-3">Summary</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--rule)]">
                {pathEntries.flatMap(([apiPath, methods]) =>
                  Object.entries(methods).map(([method, op]) => (
                    <tr key={`${method}-${apiPath}`}>
                      <td className="px-4 py-2.5 font-mono text-[13px] font-semibold uppercase">
                        {method}
                      </td>
                      <td className="px-4 py-2.5 font-mono text-[13px]">
                        {apiPath}
                      </td>
                      <td className="px-4 py-2.5 text-[var(--text-muted)]">
                        {op.summary}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>

        <section className="space-y-4 border-t border-[var(--rule)] pt-8">
          <h2 className="text-[24px] font-semibold">
            Error codes, rate limits, and versioning
          </h2>
          <ul className="divide-y divide-[var(--rule)] border-y border-[var(--rule)] text-[14px]">
            <li className="py-3">
              <strong>Error envelope:</strong>{" "}
              <code className="text-[13px]">
                {`{ "error": { "code": "...", "message": "...", "request_id": "..." } }`}
              </code>
            </li>
            <li className="py-3">
              <strong>Rate limits (HTTP 429):</strong> Responses include{" "}
              <code className="text-[13px]">Retry-After</code>,{" "}
              <code className="text-[13px]">X-RateLimit-Limit</code>, and{" "}
              <code className="text-[13px]">X-RateLimit-Remaining</code>.
            </li>
            <li className="py-3">
              <strong>Versioning:</strong> Breaking schema changes require a new
              major path prefix (<code className="text-[13px]">/v2</code>).
              Additive fields are non-breaking.
            </li>
          </ul>
        </section>
      </div>
    </PublicShell>
  );
}
