# Security Policy

## Reporting a Vulnerability

If you discover a security vulnerability in **LinguScan**, please **do not** open a public GitHub issue.

Instead, report it privately via GitHub Security Advisories (**Security → Report a vulnerability** in the repository). Please include:

- A clear description of the vulnerability and its impact
- Steps to reproduce or a minimal proof of concept
- Any suggested fix or mitigation

We aim to acknowledge reports within 48 hours and release a fix promptly.

## Security Architecture Highlights

- **SSRF & XSS Protection:** Reading Mode validates URL schemes and resolves DNS (including redirect hops) to block private/loopback/internal IP ranges, strips scripts/event handlers, and renders web content in a sandboxed iframe (`sandbox="allow-scripts"`).
- **Authentication & Sessions:** Passwords are hashed with `bcrypt` (cost 12). Bearer session tokens are stored as SHA-256 hashes in `user_sessions` with a 30-day TTL and multi-device revocation support.
- **Upload & Abuse Limits:** Image uploads (max 10 MB, magic-byte & pixel-count checks), Excel imports (max 5 MB, `.xlsx` only, max 5,000 rows), and sensitive endpoints are protected by sliding-window rate limits.
- **Deployment Best Practices:** Always set a strong `POSTGRES_PASSWORD`, bind PostgreSQL/Ollama to localhost or an internal Docker network, and serve the API behind HTTPS in production.
