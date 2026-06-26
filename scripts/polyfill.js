// Node 21 polyfill for process.getBuiltinModule (added in Node 22).
// Required for Next 16 Turbopack runtime when loading server externals.
if (typeof process.getBuiltinModule !== "function") {
  const { createRequire } = require("module");
  const req = createRequire(__filename);
  process.getBuiltinModule = (id) => {
    try {
      return req(id);
    } catch {
      return undefined;
    }
  };
}
