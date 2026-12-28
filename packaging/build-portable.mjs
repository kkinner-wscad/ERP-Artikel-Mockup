import { execFileSync } from "node:child_process";
import { copyFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
if (process.platform !== "win32" || process.arch !== "x64") {
  throw new Error("Run this build with the Windows x64 Node.js runtime to package its node.exe.");
}
const runtimeLicense = join(dirname(process.execPath), "LICENSE");
if (!existsSync(runtimeLicense)) throw new Error("Use a Node.js distribution that includes its LICENSE file.");

execFileSync(process.execPath, ["node_modules/vinext/dist/cli.js", "build"], {
  cwd: root,
  env: { ...process.env, ERP_MOCKUP_LOCAL: "1", ERP_MOCKUP_PORTABLE: "1" },
  stdio: "inherit",
});

const staging = mkdtempSync(join(tmpdir(), "erp-mockup-portable-"));
try {
  const packageName = "ERP-Artikel-Mockup-QA-Windows-x64";
  const target = join(staging, packageName);
  cpSync(join(root, "dist", "standalone"), target, { recursive: true, dereference: true });
  cpSync(join(root, "packaging", "portable"), target, { recursive: true });
  const runtime = join(target, "runtime");
  mkdirSync(runtime);
  copyFileSync(process.execPath, join(runtime, "node.exe"));
  copyFileSync(runtimeLicense, join(runtime, "LICENSE-Node.js.txt"));
  const licenses = join(target, "licenses");
  mkdirSync(licenses);
  for (const [name, license] of [["vinext", "LICENSE"], ["next", "license.md"], ["react-server-dom-webpack", "LICENSE"], ["sql.js", "LICENSE"]]) {
    copyFileSync(join(root, "node_modules", name, license), join(licenses, `LICENSE-${name}.txt`));
  }
  mkdirSync(join(target, "docs"));
  copyFileSync(join(root, "docs", "QA-Test-Artikelanlage-End-to-End.md"), join(target, "docs", "QA-Test-Artikelanlage-End-to-End.md"));
  writeFileSync(join(target, "VERSION.txt"), `Node.js ${process.version} (Windows x64)\n`);

  const outputs = join(root, "outputs");
  mkdirSync(outputs, { recursive: true });
  const archive = join(outputs, packageName + ".zip");
  execFileSync("tar.exe", ["-a", "-cf", archive, "-C", staging, packageName], { stdio: "inherit" });
  console.log(archive);
} finally {
  if (staging.startsWith(join(tmpdir(), "erp-mockup-portable-"))) rmSync(staging, { recursive: true, force: true });
}
