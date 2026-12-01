import fs from 'node:fs';
import path from 'node:path';

function cell(value) {
  if (value === null || value === undefined) return '';
  return String(value).replaceAll('|', '\\|').replaceAll('\n', ' ');
}

function table(headers, rows) {
  if (!rows.length) return '_none_\n';
  return (
    [
      `| ${headers.join(' | ')} |`,
      `| ${headers.map(() => '---').join(' | ')} |`,
      ...rows.map((row) => `| ${row.map(cell).join(' | ')} |`),
    ].join('\n') + '\n'
  );
}

function markdown(result) {
  const lines = [];
  lines.push(`# QA run ${result.runId}`);
  lines.push('');
  lines.push(`- Status: **${result.status}** (exit ${result.exitCode})`);
  lines.push(`- Started: ${result.startedAt}`);
  lines.push(`- Duration: ${result.timings?.totalMs ?? '?'} ms`);
  lines.push(`- Config: \`${result.configPath}\``);
  lines.push(`- Artifact: \`${result.artifact?.url ?? '(none)'}\` (${result.artifact?.kind ?? 'n/a'})`);
  lines.push(`- Viewport: ${result.viewport?.join('x') ?? 'n/a'}`);
  if (result.fatal) lines.push(`- Fatal: ${result.fatal}`);
  lines.push('');

  lines.push('## Gates');
  lines.push('');
  lines.push(
    table(
      ['Gate', 'Subject', 'Pass', 'Detail'],
      (result.gates || []).map((gate) => [gate.kind, gate.name, gate.pass ? 'yes' : 'NO', gate.detail]),
    ),
  );

  lines.push('## Checks');
  lines.push('');
  lines.push(
    table(
      ['Name', 'Pass', 'Duration ms', 'Detail'],
      (result.checks || []).map((check) => [
        check.name,
        check.pass ? 'yes' : 'NO',
        check.durationMs,
        typeof check.detail === 'string' ? check.detail : JSON.stringify(check.detail),
      ]),
    ),
  );

  lines.push('## Boxes');
  lines.push('');
  lines.push(
    table(
      ['Name', 'BBox', 'Step', 'Samples', 'Land', 'Unfilled', 'Doubles', 'Allowed doubles', 'Pass'],
      (result.boxes || []).map((box) => [
        box.name,
        box.bbox.join(','),
        box.step,
        box.samples,
        box.landSamples,
        box.unfilled,
        box.disallowed,
        box.allowedDoubles,
        box.pass ? 'yes' : 'NO',
      ]),
    ),
  );
  for (const box of result.boxes || []) {
    if (box.unfilledPoints?.length) {
      lines.push(
        `- ${box.name} unfilled points (${box.unfilled} total, first ${box.unfilledPoints.length}): ` +
          box.unfilledPoints.map((point) => `(${point.lon},${point.lat})`).join(' '),
      );
    }
    if (box.disallowedPoints?.length) {
      lines.push(
        `- ${box.name} disallowed doubles (first ${box.disallowedPoints.length}): ` +
          box.disallowedPoints
            .map((point) => `(${point.lon},${point.lat})[${point.owners.join(' + ')}]`)
            .join(' '),
      );
    }
  }

  lines.push('');
  lines.push('## Probes');
  lines.push('');
  lines.push(
    table(
      ['Name', 'Lon', 'Lat', 'Owners', 'Overlays', 'Land', 'Expect', 'Not', 'Pass'],
      (result.probes || []).map((probe) => [
        probe.name,
        probe.lon,
        probe.lat,
        probe.owners.join(',') || '(none)',
        probe.overlays.join(',') || '(none)',
        probe.land ? 'yes' : 'NO',
        (probe.expect || []).join(',') || '-',
        (probe.not || []).join(',') || '-',
        probe.pass ? 'yes' : 'NO',
      ]),
    ),
  );

  lines.push('## Screenshots');
  lines.push('');
  lines.push(
    table(
      ['Name', 'Mode', 'Region', 'Zoom', 'Hide', 'File', 'Duration ms'],
      (result.screenshots || []).map((shot) => [
        shot.name,
        shot.mode || '(current)',
        (shot.region || []).join(',') || '-',
        shot.zoom ?? '-',
        (shot.hide || []).join(',') || '-',
        shot.file || '-',
        shot.durationMs,
      ]),
    ),
  );

  lines.push('## Page errors');
  lines.push('');
  const errors = result.pageErrors || [];
  if (!errors.length) lines.push('_none_');
  else {
    for (const error of errors) lines.push(`- [${error.phase}] ${error.type}: ${error.message}`);
  }
  lines.push('');

  lines.push('## Timings');
  lines.push('');
  lines.push(table(['Phase', 'ms'], Object.entries(result.timings || {})));

  lines.push('## Cleanup');
  lines.push('');
  lines.push(table(['Resource', 'Value'], Object.entries(result.cleanup || {})));
  lines.push('');
  return lines.join('\n');
}

export function writeReports(runDir, result) {
  fs.mkdirSync(runDir, { recursive: true });
  const jsonPath = path.join(runDir, 'report.json');
  const mdPath = path.join(runDir, 'report.md');
  fs.writeFileSync(jsonPath, `${JSON.stringify(result, null, 2)}\n`);
  fs.writeFileSync(mdPath, markdown(result));
  return { jsonPath, mdPath };
}
