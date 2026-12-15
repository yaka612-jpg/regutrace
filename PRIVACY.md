# ReguTrace Privacy Policy

**Effective Date:** December 15, 2026

## 100% Runs on Atlassian — Zero External Data Egress
**ReguTrace** is built exclusively on Atlassian Forge (`nodejs24.x` runtime) with zero external network egress permissions (`permissions.external` is not declared in `manifest.yml`).

- **No Personal Data Stored Outside Atlassian:** ReguTrace does not transmit, copy, or store Jira issues, Confluence pages, user profiles, or GxP/CAPA records on any third-party server or external AI provider.
- **Atlassian-Hosted Storage Only:** Append-only FDA 21 CFR Part 11 SHA-256 hash-chain sign-off records and Confluence spec drift timestamps are stored exclusively inside Atlassian-managed Forge Key-Value Storage (`storage:app`) within the customer's Atlassian Cloud tenancy.
- **No External Analytics or Trackers:** ReguTrace contains no third-party telemetry, cookies, or external analytics SDKs.
- **Contact:** For support or security inquiries, open an issue at https://github.com/yaka612-jpg/regutrace/issues or email `yaka1.yt1@gmail.com`.
