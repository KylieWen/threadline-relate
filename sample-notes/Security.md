# Security

Threadline treats Markdown as data, never code. The browser renders note text with `textContent` and a restrictive CSP. The local server validates Host and port, accepts GET-only API queries, and binds to loopback.

Cypher values are passed as parameters rather than interpolated into query text.

#security #local-first
