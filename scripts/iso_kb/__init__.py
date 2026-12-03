"""Read-only query service over the viewer datasets (viewer/public/data/<spec>/): REST under /kb, MCP at /mcp.

Modules: normalize (query parsing, same rules as viewer/src/search.ts), text (block HTML -> agent text),
store (datasets, structured lookups, FTS5 search), security (token, limits, audit), api / mcp_server
(the two front ends), app (ASGI composition). Entry point: scripts/iso_kb_serve.py.
"""
