import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

interface AssetRule {
  targetTriangles: number;
  textureSize: 256 | 512 | 1024;
  stripPbr: boolean;
  note: string;
}

interface GlbPacket {
  json: Record<string, any>;
  rest: Buffer;
}

const MODEL_DIR = path.resolve('public/models');
const GLTF_TRANSFORM = '@gltf-transform/cli@4.5.1';

const ASSET_RULES: Record<string, AssetRule> = {
  hero_rider: {
    targetTriangles: 6200,
    textureSize: 512,
    stripPbr: true,
    note: 'main rider: keep facial detail, halve deformation cost',
  },
  snow_fox_mascot: {
    targetTriangles: 6150,
    textureSize: 512,
    stripPbr: true,
    note: 'mascot: keep facial detail, preserve all four animations',
  },
  village_spectator: {
    targetTriangles: 6200,
    textureSize: 256,
    stripPbr: true,
    note: 'background animated villager: smaller texture is sufficient',
  },
  sled_hero: {
    targetTriangles: 5700,
    textureSize: 512,
    stripPbr: true,
    note: 'T3 Aurora hero sled: preserve smart topology, keep a single compact baseColor texture',
  },
  ice_guardian: {
    targetTriangles: 10200,
    textureSize: 256,
    stripPbr: true,
    note: 'distant one-off landmark: aggressive texture reduction, moderate geometry reduction',
  },
  expedition_crystal_tunnel: {
    targetTriangles: 9000,
    textureSize: 512,
    stripPbr: false,
    note: 'Meshy crystal tunnel hero: keep interior crystal texture detail',
  },
  expedition_crystal_tunnel_gate: {
    targetTriangles: 14000,
    textureSize: 1024,
    stripPbr: false,
    note: 'Meshy tunnel entrance/exit transition arch',
  },
};

function readGlb(filePath: string): GlbPacket {
  const buffer = readFileSync(filePath);
  if (buffer.length < 20 || buffer.readUInt32LE(0) !== 0x46546c67) {
    throw new Error(`${filePath} is not a GLB file`);
  }
  const jsonLength = buffer.readUInt32LE(12);
  const jsonType = buffer.readUInt32LE(16);
  if (jsonType !== 0x4e4f534a) {
    throw new Error(`${filePath} first GLB chunk is not JSON`);
  }
  return {
    json: JSON.parse(buffer.subarray(20, 20 + jsonLength).toString('utf8')),
    rest: buffer.subarray(20 + jsonLength),
  };
}

function writeGlb(filePath: string, packet: GlbPacket): void {
  const jsonRaw = Buffer.from(JSON.stringify(packet.json), 'utf8');
  const padding = (4 - (jsonRaw.length % 4)) % 4;
  const jsonChunk = padding ? Buffer.concat([jsonRaw, Buffer.alloc(padding, 0x20)]) : jsonRaw;
  const totalLength = 12 + 8 + jsonChunk.length + packet.rest.length;
  const header = Buffer.alloc(20);
  header.writeUInt32LE(0x46546c67, 0);
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(totalLength, 8);
  header.writeUInt32LE(jsonChunk.length, 12);
  header.writeUInt32LE(0x4e4f534a, 16);
  writeFileSync(filePath, Buffer.concat([header, jsonChunk, packet.rest]));
}

function stripAuxiliaryPbrTextures(inputPath: string, outputPath: string): void {
  const packet = readGlb(inputPath);
  for (const material of packet.json.materials ?? []) {
    delete material.normalTexture;
    delete material.occlusionTexture;
    delete material.emissiveTexture;
    if (material.pbrMetallicRoughness) {
      delete material.pbrMetallicRoughness.metallicRoughnessTexture;
    }
  }
  writeGlb(outputPath, packet);
}

function runGltfTransform(args: string[]): void {
  execFileSync('npx', ['--yes', GLTF_TRANSFORM, ...args], { stdio: ['ignore', 'pipe', 'pipe'] });
}

function fileKb(filePath: string): number {
  return Math.round(readFileSync(filePath).length / 1024);
}

function accessorCount(json: Record<string, any>, index: number | undefined): number {
  if (index === undefined) return 0;
  return json.accessors?.[index]?.count ?? 0;
}

function triangleCount(json: Record<string, any>): number {
  let triangles = 0;
  for (const mesh of json.meshes ?? []) {
    for (const primitive of mesh.primitives ?? []) {
      const mode = primitive.mode ?? 4;
      if (mode !== 4) continue;
      if (primitive.indices !== undefined) {
        triangles += Math.floor(accessorCount(json, primitive.indices) / 3);
      } else {
        triangles += Math.floor(accessorCount(json, primitive.attributes?.POSITION) / 3);
      }
    }
  }
  return triangles;
}

function structuralSummary(filePath: string) {
  const packet = readGlb(filePath);
  return {
    triangles: triangleCount(packet.json),
    animations: packet.json.animations?.length ?? 0,
    skins: packet.json.skins?.length ?? 0,
    textures: packet.json.textures?.length ?? 0,
    meshes: packet.json.meshes?.length ?? 0,
    fileKb: fileKb(filePath),
  };
}

function optimizeAsset(name: string, rule: AssetRule, outDir: string, write: boolean) {
  const sourcePath = path.join(MODEL_DIR, `${name}.glb`);
  if (!existsSync(sourcePath)) throw new Error(`Missing model: ${sourcePath}`);

  const workDir = path.join(outDir, `${name}.work`);
  rmSync(workDir, { recursive: true, force: true });
  mkdirSync(workDir, { recursive: true });

  const before = structuralSummary(sourcePath);
  const geometryInput = path.join(workDir, '00-input.glb');
  copyFileSync(sourcePath, geometryInput);

  let current = geometryInput;
  if (before.triangles > rule.targetTriangles) {
    const ratio = rule.targetTriangles / before.triangles;
    const simplified = path.join(workDir, '01-simplified.glb');
    runGltfTransform(['simplify', current, simplified, '--ratio', String(ratio), '--error', '1']);
    current = simplified;
  }

  if (rule.stripPbr) {
    const stripped = path.join(workDir, '02-basecolor.glb');
    stripAuxiliaryPbrTextures(current, stripped);
    current = stripped;
  }

  const pruned = path.join(workDir, '03-pruned.glb');
  runGltfTransform(['prune', current, pruned]);
  current = pruned;

  const resized = path.join(workDir, '04-resized.glb');
  runGltfTransform(['resize', current, resized, '--width', String(rule.textureSize), '--height', String(rule.textureSize)]);
  current = resized;

  const finalPath = path.join(outDir, `${name}.glb`);
  runGltfTransform(['meshopt', current, finalPath]);

  const after = structuralSummary(finalPath);
  const warnings: string[] = [];
  if (after.animations < before.animations) warnings.push(`animations decreased ${before.animations} -> ${after.animations}`);
  if (after.skins < before.skins) warnings.push(`skins decreased ${before.skins} -> ${after.skins}`);
  if (after.meshes !== before.meshes) warnings.push(`mesh count changed ${before.meshes} -> ${after.meshes}`);
  if (after.triangles > before.triangles) warnings.push(`triangle count increased ${before.triangles} -> ${after.triangles}`);

  if (write) {
    copyFileSync(finalPath, sourcePath);
  }

  return {
    name,
    note: rule.note,
    before,
    after,
    reduction: {
      triangles: before.triangles - after.triangles,
      fileKb: before.fileKb - after.fileKb,
      textures: before.textures - after.textures,
    },
    warnings,
  };
}

function main() {
  const args = process.argv.slice(2);
  const write = args.includes('--write');
  const filters = args.filter((arg) => !arg.startsWith('--'));
  const configuredOutDir = process.env.ASSET_OPT_OUT;
  const outDir = configuredOutDir
    ? path.resolve(configuredOutDir)
    : write
      ? path.resolve('.asset-optimization')
      : mkdtempSync(path.join(os.tmpdir(), 'ice-chute-optimized-models-'));
  mkdirSync(outDir, { recursive: true });
  if (!write && realpathSync(outDir) === realpathSync(MODEL_DIR)) {
    throw new Error('Dry-run output directory must not be public/models');
  }

  const names = filters.length > 0 ? filters : Object.keys(ASSET_RULES);
  const unknown = names.filter((name) => !ASSET_RULES[name]);
  if (unknown.length) throw new Error(`No optimization rule for: ${unknown.join(', ')}`);

  const results = names.map((name) => optimizeAsset(name, ASSET_RULES[name], outDir, write));
  const reportPath = path.join(outDir, 'asset-optimization-report.json');
  writeFileSync(reportPath, JSON.stringify({ write, generatedAt: new Date().toISOString(), results }, null, 2));

  for (const result of results) {
    const status = result.warnings.length ? `WARN ${result.warnings.join('; ')}` : 'OK';
    console.log(
      `${result.name}: ${result.before.triangles}→${result.after.triangles} tri, ` +
        `${result.before.fileKb}→${result.after.fileKb} KB, ` +
        `${result.before.textures}→${result.after.textures} textures, ` +
        `${result.before.animations}→${result.after.animations} anims — ${status}`
    );
  }
  console.log(`report: ${reportPath}`);
  if (!write) console.log('dry run only; pass --write to replace public/models files');
}

main();
