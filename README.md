# ReguTrace — ISO 14971 FMEA, V-Model DHF Traceability & 21 CFR Part 11 Lot Release Graph for Jira + Confluence

> Built for **Atlassian Codegeist 2026** — Primary Category: **Apps for Specialized Industries** (MedTech / BioPharma / Diagnostics)  
> Bonus Prize: **Best apps with Teamwork Graph integration**  
> Architecture: **100% Runs on Atlassian (Zero External Network Egress — Verified via `forge eligibility -e production`)**  
> Forge App ID: `ari:cloud:ecosystem::app/5defe72b-11ba-430e-a002-a3fb2c6c905b` · Live Enterprise Demo Site: `https://one-atlas-nawy.atlassian.net`

### Production 1-Click Installation Link (Jira + Confluence)
- **Install ReguTrace (Production v2.1.0):** [Install on your Atlassian Cloud Site](https://developer.atlassian.com/console/install/5defe72b-11ba-430e-a002-a3fb2c6c905b?signature=AYABeLgRRWsnTt0bVzCYVsTZY9UAAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucBpzJPhu585600mvLzvGw%2FaQAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDE9r2HQOm6spFDVeeAIBEIA7Z%2BxbqxdgKIp2%2FnmVLnxrUUR5TRSboJa%2FGtluPvku2ek4b8ZhQw84DulDH4rqecpEZvxfstEbomTqV1IAB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgF10Zd6oWS%2FTvezl7mADlbyAAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQMBppKbGDvMB6Eib5tAgEQgDtYUhOXPOEqwfsk6koipbqCpYdONDbqYWkcFbiIF9WaSutpNZmc3iGMZi6F8kyfjkdGS84jErAojQQGCAAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEAW8WbaDVdQAvUbC0PFc9UrUAAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAxOtqtVU%2Bt%2Brfbj260CARCAO38M7D1W7qKzs7nKEMNT3L1epRFP6zl%2BBxPvhNgV0TssiWessTu8WUkUwi3semrX9AzMEDX2lucfUjCiAgAAAAAMAAAQAAAAAAAAAAAAAAAAAFPGMvTjHkMrBDCre09A7RT%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADJpWAWXWy6XJwRJ4fp13Bs7X7bmUJlXpWx7e2FRvKaBHgOyzdAQEBkf7OZlKy63Ldd4tQpFt70tXisSREHEbBYZSfI%3D&product=jira&product=confluence)
- **Privacy Policy:** [PRIVACY.md](https://github.com/yaka612-jpg/regutrace/blob/main/PRIVACY.md) (`Stores personal data? No`)
- **Public YouTube Demo Video (2m 22s, 1080p Live Confluence + Jira + Rovo):** https://youtu.be/atIziwmv4tU

---

## The Specialized Industry Problem (MedTech & BioPharma)

Medical device and biopharma Quality Assurance (QA), Regulatory Affairs (RA), and Clinical Engineering teams maintain **Design History Files (DHF)** under **FDA 21 CFR 820.30 / Part 11**, **ISO 13485**, **ISO 14971**, and **IEC 62304**. Design Specifications and SOPs live in **Confluence**, while Design Inputs, IQ/OQ/PQ Verification Protocols, and Field CAPA Deviations live in **Jira**. Because those artifacts sit across separate products, regulated teams face three audit-failing hazards:
1. **Unchecked Open CAPA Blast Radius:** Releasing a medical device lot while a 1-hop or 2-hop linked CAPA deviation (e.g., sensor thermal drift) is still open.
2. **Stale Validation Drift:** Editing a controlled Confluence Design Specification *after* the linked OQ/PQ verification protocol already passed — invalidating FDA audit compliance.
3. **Mutable Sign-Off Trails:** Relying on plain comments instead of tamper-evident **21 CFR Part 11** SHA-256 hash-chained electronic records.

---

## Cross-Product Forge Architecture

1. **`confluence:contentBylineItem` (`ReguTrace GxP Traceability`):** Renders directly beneath the title of Confluence Design Spec / SOP pages, surfacing linked Jira Design Inputs, open CAPA holds, and Stale Validation Drift alerts via Atlassian Teamwork Graph.
2. **`jira:projectPage` (`ReguTrace DHF & Lot Matrix`):** Executive QA/RA V-Model Traceability Matrix ranking every medical device lot by Release Readiness Index (`0–100`), ISO 14971 Pre/Post RPN, and CAPA Holds — with a **1-Click `Seed MedTech DHF & CAPA Cohort` button** that creates 2 real Confluence GxP specs + 4 linked Jira tickets.
3. **`jira:issuePanel` (`ReguTrace ISO 14971 & Part 11`):** Deterministic **ISO 14971 FMEA (`RPN = S × O × D`) & ALARP** analyzer, BFS multi-hop Teamwork Graph Blast Radius explorer, and **FDA 21 CFR Part 11 Tamper-Evident SHA-256 Hash-Chained Electronic Sign-Off Ledger** stored in `@forge/kvs` (`GENESIS → HEAD` live cryptographic verification).
4. **`rovo:agent` (`ReguTrace QA Inspector`) & `rovo:mcp` (`ReguTrace GxP MCP`):** 4 deterministic `GET` actions (`inspect-lot-release`, `compute-fmea-rpn`, `trace-dhf-blast-radius`, `verify-part11-chain`).
5. **Proactive Confluence & Jira Drift Trigger (`ignoreSelf: true`):** Captures Confluence spec modification timestamps (`avi:confluence:updated:page`) in `@forge/kvs` without mutating pages or triggering loops.

---

## Live Production Screenshots (`one-atlas-nawy.atlassian.net`)

| View | Live Screenshot |
|---|---|
| **1. MedTech DHF V-Model & Lot Release Matrix (`jira:projectPage`)** | ![DHF Matrix](docs/screenshots/01_dhf_vmodel_matrix.png) |
| **2. Live Confluence GxP Spec Byline (`confluence:contentBylineItem`)** | ![Confluence Byline](docs/screenshots/02_confluence_byline_gxp.png) |
| **3. ISO 14971 FMEA & 21 CFR Part 11 SHA-256 Chain (`jira:issuePanel`)** | ![FMEA & Part 11](docs/screenshots/03_fmea_part11_chain.png) |
| **4. Live Rovo Agent (`ReguTrace QA Inspector`) & Teamwork Graph** | ![Rovo QA Inspector](docs/screenshots/04_rovo_qa_inspector.png) |
| **5. Forge Production Distribution (`Runs on Atlassian`)** | ![Forge Distribution](docs/screenshots/05_forge_roa_install.png) |

---

## Local Verification

```bash
npm install
npm test
forge lint
forge deploy -e production
```
