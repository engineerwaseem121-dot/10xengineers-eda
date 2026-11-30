'use strict';
/*
 * Bus register-block template: APB, AXI4-Lite and Wishbone (classic) slaves with a register map.
 *
 * The register map comes from the specification (dvflow.json → behavior.registers), never from the RTL:
 *   "registers": [ { "name": "CTRL", "offset": "0x8", "reset": "0", "access": "rw", "mask": "0x3" }, … ]
 *     access   rw | ro | wo | w1c          (w1c: writing 1 clears the bit)
 *     mask     bits that exist (others read 0, writes ignored); default all ones
 *     volatile true when hardware also changes the register (its read value is not checked, only the response)
 *   "unmapped": "error" (default when the bus has an error signal) | "ignore"
 *   "addressing": "byte" | "word"          (default: byte, or word when the offsets do not fit the address port)
 *
 * The testbench drives real bus transfers (APB setup/access with wait states, AXI4-Lite's five channels with
 * valid/ready, Wishbone cyc/stb/ack) and checks every read value and every response against the register model.
 * Tests: reset (reset values), smoke (write/read back), boundary (patterns, read-only, unmapped, byte strobes),
 * random (random register/unmapped transfers).
 */

class MapError extends Error {}
const need = (x, why) => { if (!x) throw new MapError(why); return x; };
const big = v => (v == null || v === '' ? null : BigInt(String(v).replace(/_/g, '')));
const H = (w, v) => `${w}'h${BigInt.asUintN(w, BigInt(v)).toString(16)}`;

function busPorts(cfg, ports, protocol) {
  const find = (re, dir) => ports.find(p => (!dir || p.dir === dir) && re.test(p.name));
  const r = {};
  if (protocol === 'apb') {
    Object.assign(r, { sel: find(/^psel/i, 'input'), en: find(/^penable/i, 'input'), we: find(/^pwrite/i, 'input'), addr: find(/^paddr/i, 'input'),
      wdata: find(/^pwdata/i, 'input'), rdata: find(/^prdata/i, 'output'), ready: find(/^pready/i, 'output'), err: find(/^pslverr/i, 'output'),
      strb: find(/^pstrb/i, 'input'), prot: find(/^pprot/i, 'input') });
    need(r.sel && r.en && r.we && r.addr && r.wdata && r.rdata, 'APB needs psel, penable, pwrite, paddr, pwdata and prdata');
  } else if (protocol === 'axi4lite') {
    const s = re => find(new RegExp('^(?:.*_)?' + re + '$', 'i'));
    Object.assign(r, { awaddr: s('awaddr'), awvalid: s('awvalid'), awready: s('awready'), awprot: s('awprot'), wdata: s('wdata'), wstrb: s('wstrb'),
      wvalid: s('wvalid'), wready: s('wready'), bresp: s('bresp'), bvalid: s('bvalid'), bready: s('bready'), araddr: s('araddr'), arvalid: s('arvalid'),
      arready: s('arready'), arprot: s('arprot'), rdata: s('rdata'), rresp: s('rresp'), rvalid: s('rvalid'), rready: s('rready') });
    need(r.awaddr && r.awvalid && r.awready && r.wdata && r.wvalid && r.wready && r.bvalid && r.bready && r.araddr && r.arvalid && r.arready && r.rdata && r.rvalid && r.rready, 'AXI4-Lite needs all five channels (aw/w/b/ar/r with valid/ready)');
  } else if (protocol === 'wishbone') {
    const s = re => find(new RegExp('^(wb_)?' + re + '(_i|_o)?$', 'i'));
    Object.assign(r, { cyc: s('cyc'), stb: s('stb'), we: s('we'), addr: s('adr'), wdata: ports.find(p => p.dir === 'input' && /^(wb_)?dat(_i)?$/i.test(p.name)),
      rdata: ports.find(p => p.dir === 'output' && /^(wb_)?dat(_o)?$/i.test(p.name)), sel: s('sel'), ack: s('ack'), err: s('err') });
    need(r.cyc && r.stb && r.we && r.addr && r.wdata && r.rdata && r.ack, 'Wishbone needs cyc, stb, we, adr, dat_i, dat_o and ack');
  } else throw new MapError(`protocol ${protocol} has no register-block template yet`);
  return r;
}

function busRegs(cfg, ports) {
  const b = cfg.behavior || {};
  const id = require('./identify').identify({ name: cfg.dut.top, ports }, '');
  const protocol = b.protocol || id.protocol;
  need(['apb', 'axi4lite', 'wishbone'].includes(protocol), `no APB / AXI4-Lite / Wishbone slave interface found`);
  const r = busPorts(cfg, ports, protocol);
  const regsIn = need(Array.isArray(b.registers) && b.registers.length && b.registers, 'the register map from your spec is missing: add dvflow.json → behavior.registers (name, offset, reset, access)');
  const DW = (protocol === 'axi4lite' ? r.wdata : r.wdata).width || 32;
  const AW = (protocol === 'axi4lite' ? r.awaddr : r.addr).width || 32;
  const SW = Math.max(1, DW / 8);
  const regs = regsIn.map((x, i) => ({ name: String(x.name || 'R' + i).replace(/\W/g, '_'), offset: big(x.offset), reset: big(x.reset) || 0n,
    access: String(x.access || 'rw').toLowerCase(), mask: x.mask != null ? big(x.mask) : (1n << BigInt(DW)) - 1n, volatile: !!x.volatile }));
  const maxOff = regs.reduce((m, x) => (x.offset > m ? x.offset : m), 0n);
  const word = b.addressing ? b.addressing === 'word' : maxOff >= (1n << BigInt(AW));
  const BYTES = BigInt(SW);
  const addrOf = off => (word ? off / BYTES : off);
  const errSig = protocol === 'axi4lite' ? (r.bresp && r.rresp) : !!r.err;
  const unmappedPolicy = b.unmapped || (errSig ? 'error' : 'ignore');
  // a few aligned addresses outside the map (within the address port)
  const mapped = new Set(regs.map(x => addrOf(x.offset).toString()));
  const unmapped = [];
  for (let k = 0n; unmapped.length < 3 && k < (1n << BigInt(Math.min(AW, 16))); k++) {
    const a = word ? k : k * BYTES;
    if (a >= (1n << BigInt(AW))) break;
    if (!mapped.has(a.toString())) unmapped.push(a);
  }
  // byte strobes: APB pstrb, AXI wstrb, Wishbone sel. APB's psel (also stored in r.sel) is NOT a byte strobe.
  const strobes = !!(r.strb || r.wstrb || (protocol === 'wishbone' && r.sel));
  const N = regs.length;

  /* ---------------- SV: model + bus driver tasks (module items) */
  const L = [];
  L.push(`  // register model (from the register map in dvflow.json → behavior.registers)`);
  L.push(`  logic [${DW - 1}:0] m_reg [0:${N - 1}];`);
  L.push(`  int bus_timeouts = 0;`);
  L.push(`  function automatic int reg_idx(input logic [${AW - 1}:0] a);`);
  L.push(`    case (a)`);
  regs.forEach((x, i) => L.push(`      ${H(AW, addrOf(x.offset))}: return ${i};   // ${x.name}`));
  L.push(`      default: return -1;`);
  L.push(`    endcase`);
  L.push(`  endfunction`);
  L.push(`  function automatic logic [${DW - 1}:0] strb_mask(input logic [${SW - 1}:0] s);`);
  L.push(`    for (int k = 0; k < ${SW}; k++) strb_mask[k*8 +: 8] = {8{s[k]}};`);
  L.push(`  endfunction`);
  L.push(`  task automatic model_write(input int i, input logic [${DW - 1}:0] d, input logic [${SW - 1}:0] s);`);
  L.push(`    logic [${DW - 1}:0] bm;`);
  L.push(`    case (i)   // i < 0 (unmapped) matches no item: nothing changes`);
  regs.forEach((x, i) => {
    const m = H(DW, x.mask);
    if (x.access === 'rw' || x.access === 'wo') L.push(`      ${i}: begin bm = strb_mask(s) & ${m}; m_reg[${i}] = (m_reg[${i}] & ~bm) | (d & bm); end`);
    else if (x.access === 'w1c') L.push(`      ${i}: begin bm = strb_mask(s) & ${m}; m_reg[${i}] = m_reg[${i}] & ~(d & bm); end`);
    else L.push(`      ${i}: ;   // ${x.access}: writes ignored`);
  });
  L.push(`      default: ;`);
  L.push(`    endcase`);
  L.push(`  endtask`);
  L.push(`  function automatic bit read_checked(input int i);   // is the read value predictable?`);
  L.push(`    case (i)`);
  regs.forEach((x, i) => L.push(`      ${i}: return ${x.volatile || x.access === 'wo' ? 0 : 1};`));
  L.push(`      default: return 0;`);
  L.push(`    endcase`);
  L.push(`  endfunction`);
  L.push(`  task automatic bus_check(input bit ok, input [8*32-1:0] sig, input [127:0] e, input [127:0] a, input [8*48-1:0] why);`);
  L.push(`    checks++; sc_checks[cur_sc]++;`);
  L.push(`    if (!ok) fail_check(sig, e, a, why);`);
  L.push(`  endtask`);
  // response check shared by reads and writes
  L.push(`  task automatic resp_check(input int i, input bit err, input [8*32-1:0] sig);`);
  if (errSig && unmappedPolicy === 'error') {
    L.push(`    bus_check(err == (i < 0), sig, (i < 0), err, i < 0 ? "unmapped address: error response expected" : "mapped register: OKAY response expected");`);
    L.push(`    if (i < 0) bin_hits[${2 * N}]++;`);
  } else if (errSig) {
    L.push(`    if (i >= 0) bus_check(err == 0, sig, 0, err, "mapped register: OKAY response expected");`);
  } else L.push(`    ;`);
  L.push(`  endtask`);

  const drive = (n, v) => `in_${n} = ${v};`;
  const opt = (p, v) => (p ? drive(p.name, v) : '');
  const timeoutLoop = (cond, what) => `k = 0; while (!(${cond}) && k < 200) begin @(negedge clk); #1; k++; end
    if (k >= 200) begin bus_timeouts++; bus_check(0, "${what}", 1, 0, "bus transfer timed out (no handshake within 200 cycles)"); end`;
  const begin = `    int k; if (!at_drive_phase) @(negedge clk); at_drive_phase = 0;`;
  const end = `    @(negedge clk); at_drive_phase = 1;`;
  let wr, rd;
  if (protocol === 'apb') {
    const rdy = r.ready ? `${r.ready.name} === 1'b1` : `1'b1`;
    const errE = r.err ? `(${r.err.name} === 1'b1)` : `1'b0`;
    const setup = (write, a, d) => `    ${drive(r.sel.name, "1'b1")} ${drive(r.en.name, "1'b0")} ${drive(r.we.name, write)} ${drive(r.addr.name, a)} ${write === "1'b1" ? drive(r.wdata.name, d) : ''} ${opt(r.strb, write === "1'b1" ? 's' : "'0")} ${opt(r.prot, "'0")}
    @(negedge clk); ${drive(r.en.name, "1'b1")} #1;
    ${timeoutLoop(rdy, r.ready ? r.ready.name : r.sel.name)}`;
    wr = `${begin}
${setup("1'b1", 'a', 'd')}
    err = ${errE};
    @(posedge clk);
    ${drive(r.sel.name, "1'b0")}
${end}
    ${drive(r.en.name, "1'b0")} ${drive(r.we.name, "1'b0")}`;
    rd = `${begin}
${setup("1'b0", 'a', '')}
    data = ${r.rdata.name}; err = ${errE};
    @(posedge clk);
    ${drive(r.sel.name, "1'b0")}
${end}
    ${drive(r.en.name, "1'b0")}`;
  } else if (protocol === 'axi4lite') {
    const isErr = x => (x ? `(${x.name}[1] === 1'b1)` : `1'b0`);
    wr = `${begin}
    aw_done = 0; w_done = 0;
    ${drive(r.awaddr.name, 'a')} ${drive(r.awvalid.name, "1'b1")} ${opt(r.awprot, "'0")} ${drive(r.wdata.name, 'd')} ${opt(r.wstrb, 's')} ${drive(r.wvalid.name, "1'b1")} ${drive(r.bready.name, "1'b0")}
    k = 0;
    while (!(aw_done && w_done) && k < 200) begin
      #1; aw_hs = in_${r.awvalid.name} && (${r.awready.name} === 1'b1); w_hs = in_${r.wvalid.name} && (${r.wready.name} === 1'b1);
      @(posedge clk); if (aw_hs) aw_done = 1; if (w_hs) w_done = 1;
      @(negedge clk); if (aw_done) ${drive(r.awvalid.name, "1'b0")} if (w_done) ${drive(r.wvalid.name, "1'b0")} k++;
    end
    if (k >= 200) begin bus_timeouts++; bus_check(0, "${r.awready.name}", 1, 0, "AW/W handshake timed out"); end
    ${drive(r.bready.name, "1'b1")} #1;
    ${timeoutLoop(`${r.bvalid.name} === 1'b1`, r.bvalid.name)}
    err = ${isErr(r.bresp)};
    @(posedge clk);
${end}
    ${drive(r.bready.name, "1'b0")}`;
    rd = `${begin}
    ${drive(r.araddr.name, 'a')} ${drive(r.arvalid.name, "1'b1")} ${opt(r.arprot, "'0")} ${drive(r.rready.name, "1'b0")} #1;
    ${timeoutLoop(`${r.arready.name} === 1'b1`, r.arready.name)}
    @(posedge clk);
    @(negedge clk); ${drive(r.arvalid.name, "1'b0")} ${drive(r.rready.name, "1'b1")} #1;
    ${timeoutLoop(`${r.rvalid.name} === 1'b1`, r.rvalid.name)}
    data = ${r.rdata.name}; err = ${isErr(r.rresp)};
    @(posedge clk);
${end}
    ${drive(r.rready.name, "1'b0")}`;
  } else {
    const ackE = r.err ? `(${r.ack.name} === 1'b1 || ${r.err.name} === 1'b1)` : `${r.ack.name} === 1'b1`;
    const errE = r.err ? `(${r.err.name} === 1'b1)` : `1'b0`;
    const start = (write, d) => `    ${drive(r.cyc.name, "1'b1")} ${drive(r.stb.name, "1'b1")} ${drive(r.we.name, write)} ${drive(r.addr.name, 'a')} ${write === "1'b1" ? drive(r.wdata.name, d) : ''} ${opt(r.sel, write === "1'b1" ? 's' : "'1")} #1;
    ${timeoutLoop(ackE, r.ack.name)}`;
    wr = `${begin}
${start("1'b1", 'd')}
    err = ${errE};
    @(posedge clk);
    ${drive(r.cyc.name, "1'b0")} ${drive(r.stb.name, "1'b0")} ${drive(r.we.name, "1'b0")}
${end}`;
    rd = `${begin}
${start("1'b0", '')}
    data = ${r.rdata.name}; err = ${errE};
    @(posedge clk);
    ${drive(r.cyc.name, "1'b0")} ${drive(r.stb.name, "1'b0")}
${end}`;
  }
  L.push(`  // ${protocol === 'apb' ? 'APB: setup phase, access phase, wait for pready' : protocol === 'axi4lite' ? 'AXI4-Lite: AW + W (any order), then B; AR, then R' : 'Wishbone classic: cyc/stb until ack'}`);
  L.push(`  task automatic bus_write(input logic [${AW - 1}:0] a, input logic [${DW - 1}:0] d, input logic [${SW - 1}:0] s);`);
  L.push(`    logic err; int i; bit aw_done, w_done, aw_hs, w_hs;`);
  L.push(wr);
  L.push(`    i = reg_idx(a);`);
  L.push(`    resp_check(i, err, "write_response");`);
  L.push(`    if (i >= 0) begin model_write(i, d, s); bin_hits[i * 2]++; end`);
  L.push(`  endtask`);
  L.push(`  task automatic bus_read(input logic [${AW - 1}:0] a);`);
  L.push(`    logic err; logic [${DW - 1}:0] data; int i;`);
  L.push(rd);
  L.push(`    i = reg_idx(a);`);
  L.push(`    resp_check(i, err, "read_response");`);
  L.push(`    if (i >= 0) begin`);
  L.push(`      bin_hits[i * 2 + 1]++;`);
  L.push(`      if (read_checked(i)) bus_check(data === m_reg[i], "${r.rdata.name}", m_reg[i], data, "read value differs from the register model");`);
  L.push(`    end`);
  L.push(`  endtask`);
  const decl = L.join('\n');

  /* ---------------- scenarios */
  const full = `{${SW}{1'b1}}`;
  const A = x => H(AW, addrOf(x.offset));
  const writable = regs.filter(x => x.access === 'rw' || x.access === 'wo' || x.access === 'w1c');
  const readAll = regs.map(x => `bus_read(${A(x)});`).join(' ');
  const pats = ['0', '{' + DW + "{1'b1}}", H(DW, 0xA5A5A5A5n), H(DW, 0x5A5A5A5An)];
  const sc = [
    { id: 'SC-BUS-001', req: 'REQ-BUS-01', test: 'reset', title: 'Reset values', desc: 'Read every register after reset.', stimulus: 'reset, read all', expected: 'every register reads its reset value',
      body: `do_reset(); ${readAll}` },
    { id: 'SC-BUS-002', req: 'REQ-BUS-02', test: 'smoke', title: 'Write then read back', desc: 'Write a distinct value to each writable register, then read every register.', stimulus: 'one write per register, read all', expected: 'read values follow the register model',
      body: `do_reset(); ${writable.map((x, i) => `bus_write(${A(x)}, ${H(DW, 0x11111111n * BigInt(i + 1))}, ${full});`).join(' ')} ${readAll}` },
    { id: 'SC-BUS-003', req: 'REQ-BUS-03', test: 'boundary', title: 'Patterns, read-only and unmapped addresses', desc: 'All-zeros/all-ones/alternating patterns on every register' + (strobes ? ', single-byte strobes' : '') + (unmapped.length ? ', accesses outside the map' : '') + '.', stimulus: 'patterns per register' + (unmapped.length ? ' + unmapped' : ''), expected: 'masked bits, read-only registers and error responses follow the spec',
      body: `do_reset(); ${regs.map(x => pats.map(p => `bus_write(${A(x)}, ${p}, ${full}); bus_read(${A(x)});`).join(' ')).join(' ')}${strobes ? ' ' + writable.slice(0, 2).map(x => Array.from({ length: SW }, (_, k) => `bus_write(${A(x)}, ${H(DW, 0xFFFFFFFFn)}, ${SW}'d${1 << k}); bus_read(${A(x)});`).join(' ')).join(' ') : ''}${unmapped.length ? ' ' + unmapped.map(u => `bus_write(${H(AW, u)}, ${H(DW, 0xDEADBEEFn)}, ${full}); bus_read(${H(AW, u)});`).join(' ') + ' ' + readAll : ''}` },
    { id: 'SC-BUS-004', req: 'REQ-BUS-02', test: 'random', title: 'Random transfers', desc: 'ITERATIONS random reads and writes' + (unmapped.length ? ' (about 1 in 8 outside the map)' : '') + '.', stimulus: 'random register, operation, data' + (strobes ? ', strobes' : ''), expected: 'every read and response matches the model',
      body: `do_reset(); repeat (ITERATIONS) begin : rnd_xfer
      int pick; logic [${AW - 1}:0] a; pick = $unsigned(rnd()) % ${unmapped.length ? N + 1 : N};
      case (pick) ${regs.map((x, i) => `${i}: a = ${A(x)};`).join(' ')}${unmapped.length ? ` default: a = ${H(AW, unmapped[0])};` : ' default: a = ' + A(regs[0]) + ';'} endcase
      if (rnd() & 1) bus_write(a, ${DW}'(rnd()), ${strobes ? `${SW}'(rnd())` : full}); else bus_read(a);
    end` }
  ];
  const bins = [];
  regs.forEach(x => { bins.push({ id: `BIN-BUS-${x.name}_WRITE`, scenario: 'SC-BUS-002', desc: `write ${x.name} (offset 0x${x.offset.toString(16)})`, cond: "1'b0", stimulus: 'bus_write' });
    bins.push({ id: `BIN-BUS-${x.name}_READ`, scenario: 'SC-BUS-001', desc: `read ${x.name}`, cond: "1'b0", stimulus: 'bus_read' }); });
  if (errSig && unmappedPolicy === 'error' && unmapped.length) bins.push({ id: 'BIN-BUS-ERROR_RESPONSE', scenario: 'SC-BUS-003', desc: 'error response for an unmapped address', cond: "1'b0", stimulus: 'access outside the map' });
  const label = { apb: 'APB', axi4lite: 'AXI4-Lite', wishbone: 'Wishbone' }[protocol];
  const reqs = [
    { id: 'REQ-BUS-01', text: `After reset every register shall read its reset value (${regs.map(x => `${x.name}=0x${x.reset.toString(16)}`).join(', ')}).` },
    { id: 'REQ-BUS-02', text: `${label} writes shall update ${writable.map(x => x.name).join(', ') || 'no register'} as the register map defines (access type, mask${strobes ? ', byte strobes' : ''}); reads shall return the stored value.` },
    { id: 'REQ-BUS-03', text: `Read-only bits shall ignore writes${errSig && unmappedPolicy === 'error' ? '; an access outside the map shall get an error response' : ''}.` }
  ];
  const inputsAll = ports.filter(p => p.dir === 'input' && p.name !== cfg.clock.name && p.name !== (cfg.reset && cfg.reset.name)).map(p => ({ name: p.name, width: p.width || 1 }));
  return {
    seq: true, roles: { protocol }, inputs: inputsAll, outputs: ports.filter(p => p.dir === 'output').map(p => ({ name: p.name, width: p.width || 1 })),
    decl, reset: regs.map((x, i) => `    m_reg[${i}] = ${H(DW, x.reset & x.mask)};`).join('\n'), step: '', checks: [], checkCode: '    ;',
    requirements: reqs, scenarios: sc, bins, sva: '', svOnly: true,
    note: `${label} register block: ${N} registers${unmapped.length ? `, ${unmapped.length} unmapped test addresses` : ''}; byte strobes ${strobes ? `present (${(r.strb || r.wstrb || r.sel).name}) — byte-enable writes are checked` : 'not on this interface — full-width writes only'}`
  };
}

module.exports = { busRegs, MapError };
