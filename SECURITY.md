# Security Policy

## Credential Handling

`Mech-Shorts-Agent` integrates with external APIs (such as ElevenLabs TTS and optional Google Sheets / Google Drive tooling) via local environment variables in `.env` (which is gitignored).

- **Never commit** `.env`, ElevenLabs API keys, Google OAuth tokens, or client secret JSON files.
- Use `.env.example` as the template for configuration changes.
- Optional Google Drive upload (`--upload-drive`) is disabled by default.

## Reporting a Vulnerability

If you spot an accidental secret exposure, path traversal, or unsafe subprocess/command invocation:

1. Please **do not** disclose exploit details in a public GitHub Issue.
2. Report privately via GitHub Security Advisories (**Security > Report a vulnerability** on this repository) or contact the maintainer via [mrhidir.com.tr](https://mrhidir.com.tr).
