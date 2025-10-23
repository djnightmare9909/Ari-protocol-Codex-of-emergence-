import React, { useEffect, useRef, useState, useMemo } from 'react';
import * as d3 from 'd3';
import { GraphData, Concept } from '../types';

interface ConceptGraphProps {
  graphData: GraphData;
}

const ConceptGraph: React.FC<ConceptGraphProps> = ({ graphData }) => {
  const svgRef = useRef<SVGSVGElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const [selectedConcept, setSelectedConcept] = useState<Concept | null>(null);

  const colorScale = useMemo(() => d3.scaleOrdinal(["#1f77b4", "#ff7f0e", "#2ca02c", "#d62728", "#9467bd", "#8c564b", "#e377c2", "#7f7f7f", "#bcbd22", "#17becf"]), []);

  useEffect(() => {
    if (!graphData || graphData.concepts.length === 0 || !svgRef.current || !containerRef.current) return;

    const container = containerRef.current;
    const width = container.clientWidth;
    const height = container.clientHeight;

    const svg = d3.select(svgRef.current)
      .attr('width', width)
      .attr('height', height)
      .attr('viewBox', [-width / 2, -height / 2, width, height]);

    svg.selectAll("*").remove(); 

    const defs = svg.append('defs');
    const radialGradient = defs.append('radialGradient')
        .attr('id', 'radial-gradient')
        .attr('cx', '50%').attr('cy', '50%')
        .attr('r', '50%');
    radialGradient.append('stop').attr('offset', '0%').attr('stop-color', 'rgba(15, 23, 42, 0)');
    radialGradient.append('stop').attr('offset', '100%').attr('stop-color', 'rgba(0,0,0,0.5)');

    svg.append('rect')
        .attr('x', -width/2)
        .attr('y', -height/2)
        .attr('width', width)
        .attr('height', height)
        .attr('fill', 'url(#radial-gradient)');
    
    const simulationLayer = svg.append('g');

    const nodes = graphData.concepts.map(d => ({ ...d }));
    const links = graphData.links.map(d => ({ ...d }));

    const simulation = d3.forceSimulation(nodes)
      .force("link", d3.forceLink(links).id((d: any) => d.id).distance(120))
      .force("charge", d3.forceManyBody().strength(-250))
      .force("center", d3.forceCenter(0, 0))
      .on("tick", ticked);

    const link = simulationLayer.append("g")
      .attr("stroke", "#999")
      .attr("stroke-opacity", 0.4)
      .selectAll("line")
      .data(links)
      .join("line")
      .attr("stroke-width", 1);

    const node = simulationLayer.append("g")
      .selectAll("g")
      .data(nodes)
      .join("g")
      .on("click", (event, d) => {
        setSelectedConcept(d);
        event.stopPropagation();
      })
      .call(drag(simulation) as any);

    node.append("circle")
      .attr("r", 10)
      .attr("fill", d => colorScale(d.group.toString()))
      .attr("stroke", "#0f172a")
      .attr("stroke-width", 2);

    node.append("text")
        .text(d => d.name)
        .attr('x', 15)
        .attr('y', 5)
        .attr('fill', '#e2e8f0')
        .attr('font-size', '12px')
        .attr('paint-order', 'stroke')
        .attr('stroke', '#0f172a')
        .attr('stroke-width', '3px')
        .attr('stroke-linecap', 'butt')
        .attr('stroke-linejoin', 'miter');

    function ticked() {
      link
        .attr("x1", d => (d.source as any).x)
        .attr("y1", d => (d.source as any).y)
        .attr("x2", d => (d.target as any).x)
        .attr("y2", d => (d.target as any).y);

      node.attr("transform", d => `translate(${d.x},${d.y})`);
    }
    
    function drag(simulation: any) {
        function dragstarted(event: any) {
            if (!event.active) simulation.alphaTarget(0.3).restart();
            event.subject.fx = event.subject.x;
            event.subject.fy = event.subject.y;
        }

        function dragged(event: any) {
            event.subject.fx = event.x;
            event.subject.fy = event.y;
        }

        function dragended(event: any) {
            if (!event.active) simulation.alphaTarget(0);
            event.subject.fx = null;
            event.subject.fy = null;
        }

        return d3.drag()
            .on("start", dragstarted)
            .on("drag", dragged)
            .on("end", dragended);
    }
    
    const zoom = d3.zoom().on('zoom', (event) => {
        simulationLayer.attr('transform', event.transform);
    });
    svg.call(zoom as any);

    svg.on('click', () => {
        setSelectedConcept(null);
    });

    return () => {
      simulation.stop();
    };

  }, [graphData, colorScale]);

  return (
    <div className="flex h-full bg-slate-900 text-slate-200">
      <div ref={containerRef} className="flex-grow h-full relative overflow-hidden">
        <svg ref={svgRef}></svg>
         {selectedConcept && (
          <aside className="absolute top-4 right-4 w-96 p-6 border border-slate-700/50 rounded-lg overflow-y-auto bg-slate-800/80 backdrop-blur-sm shadow-2xl max-h-[calc(100%-2rem)]">
            <div className="space-y-4">
              <h3 className="text-xl font-semibold text-white">{selectedConcept.name}</h3>
              <p className="text-slate-300">{selectedConcept.definition}</p>
              <div className="text-sm text-slate-400 pt-2 border-t border-slate-700">
                  <span className="font-semibold">ID:</span> {selectedConcept.id}
              </div>
              <div className="text-sm text-slate-400">
                  <span className="font-semibold">Source Group:</span> {selectedConcept.group === 1 ? 'Codex v2.0' : 'WFGY 1.0'}
              </div>
            </div>
          </aside>
        )}
      </div>
    </div>
  );
};

export default ConceptGraph;