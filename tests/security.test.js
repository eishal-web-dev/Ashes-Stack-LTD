import test from "node:test";
import assert from "node:assert/strict";
import { base32Encode, base32Decode, hotp, matchTotp } from "../lib/totp.js";
import { clientIp, requestMeta, safeRequest, rateKey } from "../lib/securityPrimitives.js";
test("RFC 4226/6238 test vectors and base32", () => {
  const secret = base32Encode(Buffer.from("12345678901234567890"));
  assert.equal(base32Decode(secret).toString(), "12345678901234567890");
  assert.equal(hotp(secret, 0), "755224");
  assert.equal(hotp(secret, 1), "287082");
  assert.equal(hotp(secret, 1, 8), "94287082");
  assert.equal(matchTotp(secret, "287082", 59000), 1);
  assert.equal(matchTotp(secret, "bad", 59000), null);
});
test("reject cross-site mutations, allow same origin", () => {
  assert.equal(safeRequest({method:"POST", headers:{host:"www.ashesstack.cloud", origin:"https://evil.example","sec-fetch-site":"cross-site"}}), false);
  assert.equal(safeRequest({method:"POST", headers:{host:"www.ashesstack.cloud", origin:"https://www.ashesstack.cloud","sec-fetch-site":"same-origin"}}), true);
  assert.equal(safeRequest({method:"DELETE", headers:{host:"www.ashesstack.cloud", origin:"https://evil.example"}}), false);
  assert.equal(safeRequest({method:"GET",headers:{}}), true);
});
test("trusted Vercel IP only, no token or query logging", () => {
  const old = process.env.VERCEL; process.env.VERCEL = "1";
  try {
    const req={method:"POST",url:"/api/admin/create-user?secret=do-not-log",headers:{"x-vercel-forwarded-for":"192.0.2.1","x-forwarded-for":"203.0.113.5",authorization:"do-not-log",cookie:"private-token","user-agent":"agent"},body:{password:"private-password"}};
    assert.equal(clientIp(req),"192.0.2.1");
    const meta=requestMeta(req);
    assert.equal(meta.path,"/api/admin/create-user");
    for(const s of ["do-not-log","private-token","private-password"]) assert.equal(JSON.stringify(meta).includes(s),false);
    assert.equal(clientIp({headers:{"x-vercel-forwarded-for":"192.0.2.1, 198.51.100.5"}}),null);
    assert.equal(clientIp({headers:{"x-forwarded-for":"192.0.2.1"}}),null);
    assert.notEqual(rateKey("login","192.0.2.1",0),rateKey("login","192.0.2.1",600000));
  } finally {if(old===undefined) delete process.env.VERCEL; else process.env.VERCEL=old;}
});

import { parseCookie, stringifySetCookie } from "cookie";
test("upgraded cookie serialization preserves protection", () => {
  const rendered = stringifySetCookie({name:"ashes_token",value:"test.token",httpOnly:true,secure:true,sameSite:"lax",path:"/",maxAge:43200});
  assert.match(rendered,/HttpOnly/i); assert.match(rendered,/Secure/i); assert.match(rendered,/SameSite=Lax/i);
  assert.equal(parseCookie("ashes_token=test.token").ashes_token,"test.token");
});

import { matchesOwnerProof, nonceFor, randomSecret, validPassword, ownerFilter } from "../lib/recoveryPolicy.js";
test("recovery binds verified owner, time and browser", () => {
  const secret = randomSecret();
  const proof = { nonce: nonceFor(secret), email: "owner@example.org", email_verified: true, iat: 1000 };
  const matches = (patch, cookie = secret) => matchesOwnerProof({ ...proof, ...patch }, cookie, email => email === proof.email, 1000);
  assert.equal(matches({}), true);
  assert.equal(matches({}, randomSecret()), false);
  assert.equal(matches({ nonce: undefined }), false);
  assert.equal(matches({ email_verified: false }), false);
  assert.equal(matches({ email: "other@example.org" }), false);
  assert.equal(matches({ iat: 699 }), false);
  assert.equal(matches({ iat: 1031 }), false);
});
test("recovery guards password limits and account state", () => {
  assert.equal(validPassword("a".repeat(12)), true);
  assert.equal(validPassword("a".repeat(11)), false);
  assert.equal(validPassword(" ".repeat(20)), false);
  assert.equal(validPassword("é".repeat(37)), false);
  assert.deepEqual(ownerFilter({userId:"abc", email:"owner@example.org", version:3}),
    {_id:"abc", email:"owner@example.org", role:"admin", disabledAt:null, sessionVersion:3});
});
