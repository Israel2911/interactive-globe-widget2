// REAL Engine MCP connector: a read-only MCP server (Streamable HTTP, stateless, JSON responses).
// Lets Claude or any MCP-capable assistant query REAL Engine data on the user's own plan,
// at no API cost to GEA. Public data only: no student data, no application links.

const matcher = require("./matcher");

const SERVER = { name: "real-engine", title: "REAL Engine by Global Educare Alliance", version: "1.0.0" };
const VERSIONS = ["2025-06-18", "2025-03-26", "2024-11-05"];
const INSTRUCTIONS = "REAL Engine by Global Educare Alliance (GEA): sourced data on study destinations, work rights during and after study, visa living-cost amounts, policy updates and GEA partner programs. Cite the source and checked date given with each fact. This is general information, not immigration advice; universities decide admissions and governments decide visas. GEA partners are labelled, and Malaysia is a GEA focus market.";

const S = (props, required = []) => ({ type: "object", properties: props, required, additionalProperties: false });
const TOOLS = [
  {
    name: "find_study_options",
    title: "Find study options",
    description: "Rank study destinations for a student profile using REAL Engine rules and data, with work rights, visa living-cost amounts, what to plan for, matching GEA partner programs and sources.",
    inputSchema: S({
      level: { type: "string", enum: matcher.LEVELS, description: "foundation, bachelor, master or exchange (semester abroad)" },
      field: { type: "string", enum: matcher.FIELDS },
      budget: { type: "string", enum: Object.keys(matcher.BUDGET_MAX), description: "Yearly budget in USD: lt10 (<10k), 10to20, 20to35, 35plus" },
      goal: { type: "string", enum: matcher.GOALS, description: "work (after study), cost (lowest cost), close (closer to home), short (short program first)" },
      ielts: { type: "string", enum: Object.keys(matcher.IELTS), description: "none, lt5_5 (5.0-5.5), 6 (6.0-6.5), 7 (7.0+)" },
      home: { type: "string", enum: Object.keys(matcher.NEAR), description: "Student's home region (used for 'close')" },
    }),
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  {
    name: "get_country_guide",
    title: "Country study-to-work guide",
    description: "Work rules during and after study, visa living-cost amount, what to plan for and sources for one destination.",
    inputSchema: S({ country: { type: "string", description: "e.g. Canada, Malaysia, United Kingdom, Germany, United States, Singapore, Thailand, Vietnam, Indonesia, Philippines" } }, ["country"]),
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  {
    name: "list_partner_programs",
    title: "GEA partner programs",
    description: "GEA partner universities and programs, optionally for one destination. Apply through the GEA globe after signing in.",
    inputSchema: S({ country: { type: "string", description: "Optional destination filter" } }),
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  {
    name: "get_policy_updates",
    title: "Policy and market updates",
    description: "Recent government policy and market signals affecting international students, with REAL Engine analysis and sources.",
    inputSchema: S({ region: { type: "string", description: "Optional region or country filter" } }),
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  {
    name: "list_sources",
    title: "REAL Engine source registry",
    description: "The official and secondary sources REAL Engine draws on, with what each covers and how often it updates.",
    inputSchema: S({}),
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
];

function callTool(name, args, partners) {
  const k = matcher.knowledge();
  const has = (v, q) => !q || String(v || "").toLowerCase().includes(String(q).toLowerCase());
  switch (name) {
    case "find_study_options": return matcher.match(args, partners);
    case "get_country_guide": {
      const g = matcher.countryGuide(args.country);
      return g || { error: `No REAL Engine guide for "${args.country}" yet.`, available: matcher.destinations().map(d => d.country) };
    }
    case "list_partner_programs":
      return { partners: matcher.partnerRows(partners).filter(r => has(r.destination, args.country) || has(r.key, args.country)).map(({ key, ...r }) => ({ ...r, partner: true })), howToApply: "Open the GEA interactive globe, sign in, and click the university's cube." };
    case "get_policy_updates":
      return { updates: (k.policy || []).filter(p => has(p.region, args.region)) };
    case "list_sources":
      return { sources: k.sources || [] };
    default: return null;
  }
}

function handle(msg, partners) {
  const { id, method, params } = msg || {};
  const ok = (result) => ({ jsonrpc: "2.0", id, result });
  const err = (code, message) => ({ jsonrpc: "2.0", id: id === undefined ? null : id, error: { code, message } });
  if (!msg || msg.jsonrpc !== "2.0" || typeof method !== "string") return err(-32600, "Invalid request");
  if (id === undefined) return null; // notification

  switch (method) {
    case "initialize": {
      const asked = params && params.protocolVersion;
      return ok({ protocolVersion: VERSIONS.includes(asked) ? asked : VERSIONS[0], capabilities: { tools: { listChanged: false } }, serverInfo: SERVER, instructions: INSTRUCTIONS });
    }
    case "ping": return ok({});
    case "tools/list": return ok({ tools: TOOLS });
    case "tools/call": {
      const name = params && params.name;
      if (!TOOLS.some(t => t.name === name)) return err(-32602, `Unknown tool: ${name}`);
      try {
        const data = callTool(name, (params && params.arguments) || {}, partners);
        return ok({ content: [{ type: "text", text: JSON.stringify(data) }], structuredContent: data, isError: false });
      } catch (e) {
        return ok({ content: [{ type: "text", text: "REAL Engine could not answer that request." }], isError: true });
      }
    }
    default: return err(-32601, `Method not found: ${method}`);
  }
}

function mcpHandler(partners) {
  return (req, res) => {
    res.set("Cache-Control", "no-store");
    const body = req.body;
    if (Array.isArray(body)) {
      const out = body.map(m => handle(m, partners)).filter(Boolean);
      return out.length ? res.json(out) : res.status(202).end();
    }
    const out = handle(body, partners);
    return out ? res.json(out) : res.status(202).end();
  };
}

module.exports = { mcpHandler };
