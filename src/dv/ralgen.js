'use strict';
/* UVM RAL from a small SystemRDL subset or an IP-XACT register map. */
const fs = require('fs');
const path = require('path');

function hex(v) {
  if (v == null || v === '') return 0;
  const s = String(v).trim().replace(/_/g, '');
  if (/^0x/i.test(s)) return parseInt(s, 16);
  if (/^\d+'h/i.test(s)) return parseInt(s.split(/'h/i)[1], 16);
  return parseInt(s, 10) || 0;
}

function parseRdl(text) {
  const regs = [];
  const re = /\breg\s*\{([\s\S]*?)\}\s*([A-Za-z_]\w*)\s*(?:@\s*([^;]+))?;/g;
  let m;
  while ((m = re.exec(text))) {
    const body = m[1];
    const fields = [];
    const fr = /\bfield\s*\{([\s\S]*?)\}\s*([A-Za-z_]\w*)\s*(\[[^\]]+\])?\s*;/g;
    let f;
    while ((f = fr.exec(body))) {
      const sw = /sw\s*=\s*(\w+)/.exec(f[1]);
      fields.push({ name: f[2], range: f[3] || '', access: sw ? sw[1] : 'rw' });
    }
    if (!fields.length) fields.push({ name: 'data', range: '[31:0]', access: 'rw' });
    regs.push({ name: m[2], offset: hex(m[3] || 0), reset: 0, access: 'rw', fields });
  }
  if (!regs.length) {
    const simple = /\b([A-Za-z_]\w*)\s+([A-Za-z_]\w*)\s*@\s*(0x[0-9a-fA-F]+|\d+)\s*;/g;
    while ((m = simple.exec(text))) regs.push({ name: m[2], offset: hex(m[3]), reset: 0, access: 'rw', fields: [{ name: 'data', range: '[31:0]', access: 'rw' }] });
  }
  const name = (/\baddrmap\s+([A-Za-z_]\w*)/.exec(text) || [])[1] || 'dut';
  return { name, regs, source: 'rdl' };
}

function parseIpxact(text) {
  const regs = [];
  const blocks = text.split(/<(?:\w+:)?register[\s>]/i).slice(1);
  for (const b of blocks) {
    const name = (/<(?:\w+:)?name>\s*([^<]+)/i.exec(b) || [])[1];
    const off = (/<(?:\w+:)?addressOffset>\s*([^<]+)/i.exec(b) || [])[1];
    const reset = (/<(?:\w+:)?value>\s*([^<]+)/i.exec(b) || [])[1];
    const access = (/<(?:\w+:)?access>\s*([^<]+)/i.exec(b) || [])[1];
    if (!name) continue;
    regs.push({ name: name.trim().replace(/\W/g, '_'), offset: hex(off), reset: hex(reset), access: (access || 'rw').trim(), fields: [{ name: 'data', range: '[31:0]', access: (access || 'rw').trim() }] });
  }
  const name = (/<(?:\w+:)?name>\s*([^<]+)/i.exec(text) || [])[1] || 'dut';
  return { name: String(name).trim().replace(/\W/g, '_'), regs, source: 'ipxact' };
}

function parseFile(file) {
  const text = fs.readFileSync(file, 'utf8');
  if (/\.xml$/i.test(file) || /<spirit:|<ipxact:/i.test(text)) return parseIpxact(text);
  return parseRdl(text);
}

function emit(map) {
  const n = map.name.replace(/\W/g, '_') || 'dut';
  const files = {};
  const regs = map.regs;
  files[`${n}_ral_regs.sv`] = regs.map(r => `class ${n}_${r.name}_reg extends uvm_reg;
  \`uvm_object_utils(${n}_${r.name}_reg)
  rand uvm_reg_field data;
  function new(string name = "${r.name}");
    super.new(name, 32, UVM_NO_COVERAGE);
  endfunction
  virtual function void build();
    data = uvm_reg_field::type_id::create("data");
    data.configure(this, 32, 0, "${(r.access || 'RW').toUpperCase()}", 0, ${r.reset || 0}, 1, 1, 0);
  endfunction
endclass
`).join('\n');
  files[`${n}_ral.sv`] = `class ${n}_reg_block extends uvm_reg_block;
  \`uvm_object_utils(${n}_reg_block)
${regs.map(r => `  rand ${n}_${r.name}_reg ${r.name};`).join('\n')}
  function new(string name = "${n}_reg_block");
    super.new(name, UVM_NO_COVERAGE);
  endfunction
  virtual function void build();
    default_map = create_map("default_map", 0, 4, UVM_LITTLE_ENDIAN);
${regs.map(r => `    ${r.name} = ${n}_${r.name}_reg::type_id::create("${r.name}");
    ${r.name}.configure(this);
    ${r.name}.build();
    default_map.add_reg(${r.name}, 'h${Number(r.offset).toString(16)}, "${(r.access || 'RW').toUpperCase()}");`).join('\n')}
    lock_model();
  endfunction
endclass
`;
  files[`${n}_ral_pkg.sv`] = `package ${n}_ral_pkg;
  import uvm_pkg::*;
  \`include "uvm_macros.svh"
  \`include "${n}_ral_regs.sv"
  \`include "${n}_ral.sv"
endpackage
`;
  return { files, map };
}

function generate(file, outDir) {
  const map = parseFile(file);
  if (!map.regs.length) throw new Error('no registers found in ' + file);
  const r = emit(map);
  if (outDir) {
    fs.mkdirSync(outDir, { recursive: true });
    for (const [f, c] of Object.entries(r.files)) fs.writeFileSync(path.join(outDir, f), c);
  }
  return r;
}

module.exports = { parseRdl, parseIpxact, parseFile, emit, generate };
