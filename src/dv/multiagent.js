'use strict';
/* One UVM agent per recognised interface. Starts with APB, AXI4-Lite and AXI-Stream. */
const identify = require('./identify');

const PROTOS = {
  apb: {
    need: ['psel', 'penable', 'pwrite', 'paddr', 'pwdata', 'prdata'],
    optional: ['pready', 'pslverr']
  },
  axi4lite: {
    need: ['awaddr', 'awvalid', 'awready', 'wdata', 'wvalid', 'wready', 'bvalid', 'bready', 'araddr', 'arvalid', 'arready', 'rdata', 'rvalid', 'rready'],
    optional: ['bresp', 'rresp', 'wstrb']
  },
  axis: {
    need: ['tvalid', 'tready', 'tdata'],
    optional: ['tlast', 'tkeep']
  }
};

function findPort(ports, sig) {
  const n = String(sig).toLowerCase();
  const list = ports || [];
  return list.find(p => p.name.toLowerCase() === n)
    || list.find(p => p.name.toLowerCase().endsWith('_' + n))
    || null;
}

function groups(ports) {
  const found = [];
  for (const [id, spec] of Object.entries(PROTOS)) {
    const names = {};
    let ok = true;
    for (const s of spec.need) {
      const p = findPort(ports, s);
      if (!p) { ok = false; break; }
      names[s] = p.name;
    }
    if (!ok) continue;
    for (const s of spec.optional) {
      const p = findPort(ports, s);
      if (p) names[s] = p.name;
    }
    found.push({ id, signals: Object.values(names), names, label: id });
  }
  return found;
}

function clkName(ports) {
  const c = (ports || []).find(p => p.dir === 'input' && /^(clk|clock|aclk|pclk|hclk|sclk|.*_clk|clk_.*)$/i.test(p.name));
  return (c && c.name) || 'clk';
}

function apbAgent(top, a, clk) {
  const n = `${top}_apb`;
  const p = a.names;
  const ready = p.pready ? `vif.${p.pready}` : "1'b1";
  return `// APB agent for ${top}. Passive by default so the pin-level agent keeps driving.
class ${n}_item extends uvm_sequence_item;
  \`uvm_object_utils(${n}_item)
  rand bit write;
  rand bit [${Math.max(1, 32) - 1}:0] addr;
  rand bit [31:0] data;
  bit err;
  function new(string name = "${n}_item"); super.new(name); endfunction
  function string convert2string();
    return $sformatf("APB %s addr=%0h data=%0h err=%0b", write ? "WR" : "RD", addr, data, err);
  endfunction
endclass

class ${n}_driver extends uvm_driver #(${n}_item);
  \`uvm_component_utils(${n}_driver)
  virtual ${top}_if vif;
  function new(string name, uvm_component parent); super.new(name, parent); endfunction
  task run_phase(uvm_phase phase);
    ${n}_item tr;
    vif.${p.psel} <= 1'b0;
    vif.${p.penable} <= 1'b0;
    forever begin
      seq_item_port.get_next_item(tr);
      @(posedge vif.${clk});
      vif.${p.psel} <= 1'b1;
      vif.${p.penable} <= 1'b0;
      vif.${p.pwrite} <= tr.write;
      vif.${p.paddr} <= tr.addr;
      vif.${p.pwdata} <= tr.data;
      @(posedge vif.${clk});
      vif.${p.penable} <= 1'b1;
      do @(posedge vif.${clk}); while (${ready} !== 1'b1);
      if (!tr.write) tr.data = vif.${p.prdata};
      vif.${p.psel} <= 1'b0;
      vif.${p.penable} <= 1'b0;
      seq_item_port.item_done();
    end
  endtask
endclass

class ${n}_monitor extends uvm_monitor;
  \`uvm_component_utils(${n}_monitor)
  virtual ${top}_if vif;
  uvm_analysis_port #(${n}_item) ap;
  function new(string name, uvm_component parent); super.new(name, parent); ap = new("ap", this); endfunction
  task run_phase(uvm_phase phase);
    ${n}_item tr;
    forever begin
      @(posedge vif.${clk});
      if (vif.${p.psel} && vif.${p.penable} && ${ready}) begin
        tr = ${n}_item::type_id::create("tr");
        tr.write = vif.${p.pwrite};
        tr.addr = vif.${p.paddr};
        tr.data = tr.write ? vif.${p.pwdata} : vif.${p.prdata};
        ${p.pslverr ? `tr.err = vif.${p.pslverr};` : 'tr.err = 0;'}
        ap.write(tr);
      end
    end
  endtask
endclass

class ${n}_agent extends uvm_agent;
  \`uvm_component_utils(${n}_agent)
  ${n}_driver drv;
  ${n}_monitor mon;
  uvm_sequencer #(${n}_item) sqr;
  virtual ${top}_if vif;
  function new(string name, uvm_component parent); super.new(name, parent); endfunction
  function void build_phase(uvm_phase phase);
    super.build_phase(phase);
    if (!uvm_config_db#(virtual ${top}_if)::get(this, "", "vif", vif) &&
        !uvm_config_db#(virtual ${top}_if)::get(null, "uvm_test_top", "vif", vif))
      \`uvm_fatal("NOVIF", "APB agent: virtual ${top}_if not set")
    mon = ${n}_monitor::type_id::create("mon", this);
    mon.vif = vif;
    if (get_is_active() == UVM_ACTIVE) begin
      drv = ${n}_driver::type_id::create("drv", this);
      drv.vif = vif;
      sqr = uvm_sequencer#(${n}_item)::type_id::create("sqr", this);
    end
  endfunction
  function void connect_phase(uvm_phase phase);
    if (get_is_active() == UVM_ACTIVE) drv.seq_item_port.connect(sqr.seq_item_export);
  endfunction
endclass
`;
}

function axiAgent(top, a, clk) {
  const n = `${top}_axi4lite`;
  const p = a.names;
  return `// AXI4-Lite agent for ${top}. Passive by default so the pin-level agent keeps driving.
class ${n}_item extends uvm_sequence_item;
  \`uvm_object_utils(${n}_item)
  rand bit write;
  rand bit [31:0] addr;
  rand bit [31:0] data;
  bit [1:0] resp;
  function new(string name = "${n}_item"); super.new(name); endfunction
endclass

class ${n}_driver extends uvm_driver #(${n}_item);
  \`uvm_component_utils(${n}_driver)
  virtual ${top}_if vif;
  function new(string name, uvm_component parent); super.new(name, parent); endfunction
  task run_phase(uvm_phase phase);
    ${n}_item tr;
    vif.${p.awvalid} <= 1'b0; vif.${p.wvalid} <= 1'b0; vif.${p.bready} <= 1'b0;
    vif.${p.arvalid} <= 1'b0; vif.${p.rready} <= 1'b0;
    forever begin
      seq_item_port.get_next_item(tr);
      if (tr.write) begin
        @(posedge vif.${clk});
        vif.${p.awaddr} <= tr.addr; vif.${p.awvalid} <= 1'b1;
        vif.${p.wdata} <= tr.data; vif.${p.wvalid} <= 1'b1;
        ${p.wstrb ? `vif.${p.wstrb} <= '1;` : ''}
        do @(posedge vif.${clk}); while (!(vif.${p.awready} && vif.${p.wready}));
        vif.${p.awvalid} <= 1'b0; vif.${p.wvalid} <= 1'b0; vif.${p.bready} <= 1'b1;
        do @(posedge vif.${clk}); while (!vif.${p.bvalid});
        ${p.bresp ? `tr.resp = vif.${p.bresp};` : 'tr.resp = 0;'}
        vif.${p.bready} <= 1'b0;
      end else begin
        @(posedge vif.${clk});
        vif.${p.araddr} <= tr.addr; vif.${p.arvalid} <= 1'b1; vif.${p.rready} <= 1'b1;
        do @(posedge vif.${clk}); while (!vif.${p.arready});
        vif.${p.arvalid} <= 1'b0;
        do @(posedge vif.${clk}); while (!vif.${p.rvalid});
        tr.data = vif.${p.rdata};
        ${p.rresp ? `tr.resp = vif.${p.rresp};` : 'tr.resp = 0;'}
        vif.${p.rready} <= 1'b0;
      end
      seq_item_port.item_done();
    end
  endtask
endclass

class ${n}_monitor extends uvm_monitor;
  \`uvm_component_utils(${n}_monitor)
  virtual ${top}_if vif;
  uvm_analysis_port #(${n}_item) ap;
  function new(string name, uvm_component parent); super.new(name, parent); ap = new("ap", this); endfunction
  task run_phase(uvm_phase phase);
    ${n}_item tr;
    forever begin
      @(posedge vif.${clk});
      if (vif.${p.awvalid} && vif.${p.awready} && vif.${p.wvalid} && vif.${p.wready}) begin
        tr = ${n}_item::type_id::create("tr");
        tr.write = 1; tr.addr = vif.${p.awaddr}; tr.data = vif.${p.wdata};
        ap.write(tr);
      end else if (vif.${p.rvalid} && vif.${p.rready}) begin
        tr = ${n}_item::type_id::create("tr");
        tr.write = 0; tr.addr = vif.${p.araddr}; tr.data = vif.${p.rdata};
        ap.write(tr);
      end
    end
  endtask
endclass

class ${n}_agent extends uvm_agent;
  \`uvm_component_utils(${n}_agent)
  ${n}_driver drv;
  ${n}_monitor mon;
  uvm_sequencer #(${n}_item) sqr;
  virtual ${top}_if vif;
  function new(string name, uvm_component parent); super.new(name, parent); endfunction
  function void build_phase(uvm_phase phase);
    super.build_phase(phase);
    if (!uvm_config_db#(virtual ${top}_if)::get(this, "", "vif", vif) &&
        !uvm_config_db#(virtual ${top}_if)::get(null, "uvm_test_top", "vif", vif))
      \`uvm_fatal("NOVIF", "AXI4-Lite agent: virtual ${top}_if not set")
    mon = ${n}_monitor::type_id::create("mon", this);
    mon.vif = vif;
    if (get_is_active() == UVM_ACTIVE) begin
      drv = ${n}_driver::type_id::create("drv", this);
      drv.vif = vif;
      sqr = uvm_sequencer#(${n}_item)::type_id::create("sqr", this);
    end
  endfunction
  function void connect_phase(uvm_phase phase);
    if (get_is_active() == UVM_ACTIVE) drv.seq_item_port.connect(sqr.seq_item_export);
  endfunction
endclass
`;
}

function axisAgent(top, a, clk) {
  const n = `${top}_axis`;
  const p = a.names;
  return `// AXI-Stream agent for ${top}. Passive by default so the pin-level agent keeps driving.
class ${n}_item extends uvm_sequence_item;
  \`uvm_object_utils(${n}_item)
  rand bit [31:0] data;
  rand bit last;
  function new(string name = "${n}_item"); super.new(name); endfunction
endclass

class ${n}_driver extends uvm_driver #(${n}_item);
  \`uvm_component_utils(${n}_driver)
  virtual ${top}_if vif;
  function new(string name, uvm_component parent); super.new(name, parent); endfunction
  task run_phase(uvm_phase phase);
    ${n}_item tr;
    vif.${p.tvalid} <= 1'b0;
    forever begin
      seq_item_port.get_next_item(tr);
      @(posedge vif.${clk});
      vif.${p.tvalid} <= 1'b1;
      vif.${p.tdata} <= tr.data;
      ${p.tlast ? `vif.${p.tlast} <= tr.last;` : ''}
      do @(posedge vif.${clk}); while (!vif.${p.tready});
      vif.${p.tvalid} <= 1'b0;
      seq_item_port.item_done();
    end
  endtask
endclass

class ${n}_monitor extends uvm_monitor;
  \`uvm_component_utils(${n}_monitor)
  virtual ${top}_if vif;
  uvm_analysis_port #(${n}_item) ap;
  function new(string name, uvm_component parent); super.new(name, parent); ap = new("ap", this); endfunction
  task run_phase(uvm_phase phase);
    ${n}_item tr;
    forever begin
      @(posedge vif.${clk});
      if (vif.${p.tvalid} && vif.${p.tready}) begin
        tr = ${n}_item::type_id::create("tr");
        tr.data = vif.${p.tdata};
        ${p.tlast ? `tr.last = vif.${p.tlast};` : 'tr.last = 0;'}
        ap.write(tr);
      end
    end
  endtask
endclass

class ${n}_agent extends uvm_agent;
  \`uvm_component_utils(${n}_agent)
  ${n}_driver drv;
  ${n}_monitor mon;
  uvm_sequencer #(${n}_item) sqr;
  virtual ${top}_if vif;
  function new(string name, uvm_component parent); super.new(name, parent); endfunction
  function void build_phase(uvm_phase phase);
    super.build_phase(phase);
    if (!uvm_config_db#(virtual ${top}_if)::get(this, "", "vif", vif) &&
        !uvm_config_db#(virtual ${top}_if)::get(null, "uvm_test_top", "vif", vif))
      \`uvm_fatal("NOVIF", "AXI-Stream agent: virtual ${top}_if not set")
    mon = ${n}_monitor::type_id::create("mon", this);
    mon.vif = vif;
    if (get_is_active() == UVM_ACTIVE) begin
      drv = ${n}_driver::type_id::create("drv", this);
      drv.vif = vif;
      sqr = uvm_sequencer#(${n}_item)::type_id::create("sqr", this);
    end
  endfunction
  function void connect_phase(uvm_phase phase);
    if (get_is_active() == UVM_ACTIVE) drv.seq_item_port.connect(sqr.seq_item_export);
  endfunction
endclass
`;
}

function generate(top, ports) {
  const g = groups(ports);
  const clk = clkName(ports);
  const files = {};
  for (const a of g) {
    const body = a.id === 'apb' ? apbAgent(top, a, clk) : a.id === 'axi4lite' ? axiAgent(top, a, clk) : axisAgent(top, a, clk);
    files[`agents/${top}_${a.id}_agent.sv`] = body;
  }
  files['agents/README.md'] = g.length
    ? `# Multi-agent UVM\n\nOne agent per interface. Each agent is passive unless +ACTIVE_PROTO is set, so the pin-level agent keeps driving the generated tests.\n${g.map(a => `- ${a.id}: ${a.signals.join(', ')}`).join('\n')}\n`
    : '# Multi-agent UVM\n\nNo APB, AXI4-Lite or AXI-Stream interface was recognised on this DUT.\n';
  return { files, agents: g };
}

function identifyAll(mod, text) {
  const one = identify.identify(mod, text || '');
  return { primary: one, agents: groups(mod.ports || []) };
}

module.exports = { groups, generate, identifyAll, PROTOS, findPort };
