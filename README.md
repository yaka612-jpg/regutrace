# ReguTrace — MedTech Lot Release, CAPA & FDA Traceability Guard for Jira + Confluence

- **Codegeist 2026 Track:** `Apps for Specialized Industries` + `Best apps with Teamwork Graph integration`
- **Architecture:** `100% Runs on Atlassian` (Zero External Network Egress · `Stores personal data? No`)
- **App ID:** `5defe72b-11ba-430e-a002-a3fb2c6c905b`
- **Public Demo Video:** https://youtu.be/wAJey2wHtE4
- **Privacy Policy:** [PRIVACY.md](https://github.com/yaka612-jpg/regutrace/blob/main/PRIVACY.md)
- **1-Click Production Install Link (Jira + Confluence):** [Install ReguTrace on Atlassian Cloud](https://developer.atlassian.com/console/install/5defe72b-11ba-430e-a002-a3fb2c6c905b?signature=AYABeLgRRWsnTt0bVzCYVsTZY9UAAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucBpzJPhu585600mvLzvGw%2FaQAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDE9r2HQOm6spFDVeeAIBEIA7Z%2BxbqxdgKIp2%2FnmVLnxrUUR5TRSboJa%2FGtluPvku2ek4b8ZhQw84DulDH4rqecpEZvxfstEbomTqV1IAB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgF10Zd6oWS%2FTvezl7mADlbyAAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQMBppKbGDvMB6Eib5tAgEQgDtYUhOXPOEqwfsk6koipbqCpYdONDbqYWkcFbiIF9WaSutpNZmc3iGMZi6F8kyfjkdGS84jErAojQQGCAAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEAW8WbaDVdQAvUbC0PFc9UrUAAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAxOtqtVU%2Bt%2Brfbj260CARCAO38M7D1W7qKzs7nKEMNT3L1epRFP6zl%2BBxPvhNgV0TssiWessTu8WUkUwi3semrX9AzMEDX2lucfUjCiAgAAAAAMAAAQAAAAAAAAAAAAAAAAAFPGMvTjHkMrBDCre09A7RT%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADJpWAWXWy6XJwRJ4fp13Bs7X7bmUJlXpWx7e2FRvKaBHgOyzdAQEBkf7OZlKy63Ldd4tQpFt70tXisSREHEbBYZSfI%3D&product=jira&product=confluence)

---

## Problem
- Medical device QA teams risk releasing lots while linked **Jira CAPAs** are still open.
- **Confluence Design Specs** edited after verification pass create silent FDA validation drift.
- Plain Jira comments lack tamper-evident **21 CFR Part 11** electronic sign-off records.

## What It Does
- **Confluence GxP Byline (`confluence:contentBylineItem`):** Surfaces linked Jira Design Inputs, open CAPA holds, and validation drift right inside Confluence specs via Teamwork Graph.
- **DHF & Lot Matrix (`jira:projectPage`):** Ranks medical device lots by Release Readiness (`0–100`), Pre/Post FMEA RPN, and CAPAs, with a **1-Click `Seed MedTech Cohort`** button.
- **ISO 14971 FMEA & Part 11 Hash Chain (`jira:issuePanel`):** Computes FMEA risk (`S × O × D`) and appends tamper-evident SHA-256 sign-off records in `@forge/kvs`.
- **Rovo Agent + MCP (`ReguTrace QA Inspector`):** Exposes 4 deterministic `GET` actions (`inspect-lot-release`, `compute-fmea-rpn`, `trace-dhf-blast-radius`, `verify-part11-chain`).

## 60-Second Judge Quickstart
1. Install **ReguTrace** using the **1-Click Production Install Link** above.
2. Open any Jira project → click **ReguTrace DHF & Lot Matrix** → click **`Seed MedTech Cohort`**.
3. Inspect the linked Confluence SOP's **ReguTrace GxP Traceability** byline and any Jira ticket's **ReguTrace ISO 14971 & Part 11** panel.
4. Ask **ReguTrace QA Inspector** in Rovo Chat: *"Inspect lot release readiness and open CAPA holds."*

## Live Production Screenshots (`one-atlas-nawy.atlassian.net`)
| View | Live Screenshot |
|---|---|
| **1. MedTech DHF V-Model & Lot Release Matrix (`jira:projectPage`)** | ![DHF Matrix](docs/screenshots/01_dhf_vmodel_matrix.png) |
| **2. Live Confluence GxP Spec Byline (`confluence:contentBylineItem`)** | ![Confluence Byline](docs/screenshots/02_confluence_byline_gxp.png) |
| **3. ISO 14971 FMEA & 21 CFR Part 11 SHA-256 Chain (`jira:issuePanel`)** | ![FMEA & Part 11](docs/screenshots/03_fmea_part11_chain.png) |
| **4. Live Rovo Agent (`ReguTrace QA Inspector`) & Teamwork Graph** | ![Rovo QA Inspector](docs/screenshots/04_rovo_qa_inspector.png) |
| **5. Forge Production Distribution (`Runs on Atlassian`)** | ![Forge Distribution](docs/screenshots/05_forge_roa_install.png) |

## Local Verification
```bash
npm test   # 12/12 unit tests pass
forge lint # 0 issues
```
