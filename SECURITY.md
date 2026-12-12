# Security policy

## Reporting a vulnerability

Please report security problems privately through GitHub: open the [Security tab](https://github.com/kafk3d/floorcery/security) and choose **Report a vulnerability**. Do not open a public issue, pull request or discussion for a suspected vulnerability.

Include what you found, how to reproduce it, the affected version or commit, and the impact you expect. You will get a reply within 7 days. Once a fix is released, we credit reporters who want to be named.

## Scope

In scope:

- The open-source editor in this repository, including project import and validation, the home archive, and storage in the browser.
- The local MCP server and the bridge between it and the browser (`mcp/`), including its loopback authentication and the allowlist of editor methods.
- The hosted app at `app.floorcery.app`, its sign-in, cloud projects and remote MCP server at `app.floorcery.app/mcp`, and the website at `floorcery.app`.

Out of scope:

- Findings that need a compromised device, browser or MCP client, or physical access.
- Denial of service through volume, and rate limits working as described.
- Reports from automated scanners without a demonstrated impact.
- Social engineering and spam.

## Testing the hosted service

Use your own account and your own projects. Do not access other people's data, degrade the service, or keep data you did not create. Stop and report as soon as you can show the problem. Testing that follows these rules is welcome, and we will not pursue it.

## Supported versions

Fixes are made on the `main` branch and deployed to the hosted service. Self-hosted copies should update to the latest `main`.
