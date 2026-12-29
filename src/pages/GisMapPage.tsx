import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import * as turf from '@turf/turf';
import { Compass, Layers, Upload } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { StatusText } from '../components/StatusText';

interface GisData {
  eventos: Array<Record<string, unknown>>;
  abrigos: Array<Record<string, unknown>>;
  equipes: Array<Record<string, unknown>>;
  instalacoes: Array<Record<string, unknown>>;
  setoresRisco: Array<Record<string, unknown>>;
}

interface SpatialAnalysis {
  titulo: string;
  tipo: string;
  detalhes: string[];
}

export function GisMapPage() {
  const mapElRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);
  const tileLayerRef = useRef<L.TileLayer | L.GridLayer | null>(null);

  const [data, setData] = useState<GisData | null>(null);
  const [useOnlineTiles, setUseOnlineTiles] = useState(false);
  const [layers, setLayers] = useState({
    setoresRisco: true,
    eventos: true,
    abrigos: true,
    equipes: true,
    instalacoes: true,
  });
  const [selected, setSelected] = useState<SpatialAnalysis | null>(null);
  const [importMsg, setImportMsg] = useState<string | null>(null);

  const loadData = async () => {
    const res = await apiFetch<GisData>('/api/gis/camadas');
    setData(res);
  };

  useEffect(() => {
    void loadData();
  }, []);

  // Init Leaflet map once
  useEffect(() => {
    if (!mapElRef.current || mapRef.current) return;
    const map = L.map(mapElRef.current, {
      center: [-21.762, -43.349],
      zoom: 13,
      zoomControl: true,
    });
    L.control.scale({ metric: true, imperial: false, position: 'bottomleft' }).addTo(map);
    layerGroupRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
    };
  }, []);

  // Switch between 100% Offline Canvas Cartographic Grid vs Optional Online OSM
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (tileLayerRef.current) {
      map.removeLayer(tileLayerRef.current);
      tileLayerRef.current = null;
    }

    if (useOnlineTiles) {
      const osm = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '© OpenStreetMap contributors',
        maxZoom: 19,
      });
      osm.addTo(map);
      tileLayerRef.current = osm;
    } else {
      const OfflineGrid = L.GridLayer.extend({
        createTile: function (coords: L.Coords) {
          const tile = document.createElement('canvas');
          const size = this.getTileSize();
          tile.width = size.x;
          tile.height = size.y;
          const ctx = tile.getContext('2d');
          if (ctx) {
            ctx.fillStyle = '#EEF3F8';
            ctx.fillRect(0, 0, size.x, size.y);
            ctx.strokeStyle = '#D6E0EB';
            ctx.lineWidth = 1;
            ctx.strokeRect(0, 0, size.x, size.y);
            ctx.strokeStyle = '#E4ECF4';
            ctx.beginPath();
            ctx.moveTo(size.x / 2, 0);
            ctx.lineTo(size.x / 2, size.y);
            ctx.moveTo(0, size.y / 2);
            ctx.lineTo(size.x, size.y / 2);
            ctx.stroke();
            ctx.fillStyle = '#94A3B8';
            ctx.font = '10px "IBM Plex Mono", monospace';
            ctx.fillText(`OFFLINE Z${coords.z} (${coords.x},${coords.y})`, 8, 16);
          }
          return tile;
        },
      });
      const grid = new (OfflineGrid as unknown as new () => L.GridLayer)();
      grid.addTo(map);
      tileLayerRef.current = grid;
    }
  }, [useOnlineTiles]);

  // Draw operational layers + Turf.js spatial analysis on click
  useEffect(() => {
    const group = layerGroupRef.current;
    if (!group || !data) return;
    group.clearLayers();

    // Setores de Risco Polygons
    if (layers.setoresRisco) {
      data.setoresRisco.forEach((s) => {
        try {
          const geom = JSON.parse(String(s.geojson_geometry)) as GeoJSON.Polygon;
          const grau = String(s.grau_risco ?? '');
          const color = grau.includes('R4') ? '#B91C1C' : grau.includes('R3') ? '#C2410C' : '#B45309';
          const feature = turf.feature(geom);
          const areaHa = (turf.area(feature) / 10000).toFixed(2);
          const poly = L.geoJSON(feature, {
            style: { color, weight: 2, fillColor: color, fillOpacity: 0.18 },
          });
          poly.on('click', () => {
            const instInside = data.instalacoes.filter((ic) => {
              const pt = turf.point([Number(ic.longitude), Number(ic.latitude)]);
              return turf.booleanPointInPolygon(pt, feature);
            });
            const evtsInside = data.eventos.filter((ev) => {
              const pt = turf.point([Number(ev.longitude), Number(ev.latitude)]);
              return turf.booleanPointInPolygon(pt, feature);
            });
            setSelected({
              titulo: `${String(s.codigo)} — ${String(s.nome)}`,
              tipo: `Setor de Risco (${grau.replace('_', ' ')})`,
              detalhes: [
                `Área calculada (Turf.js): ${areaHa} ha`,
                `Tipo de ameaça: ${String(s.tipo_risco)}`,
                `População exposta (ESTIMADA): ${Number(s.populacao_estimada ?? 0).toLocaleString('pt-BR')} hab.`,
                `Eventos dentro do polígono: ${evtsInside.map((e) => String(e.codigo)).join(', ') || 'Nenhum'}`,
                `Instalações críticas no setor: ${instInside.map((i) => String(i.nome)).join(', ') || 'Nenhuma'}`,
                `Fonte: ${String(s.fonte ?? 'Local')}`,
              ],
            });
          });
          poly.addTo(group);
        } catch {
          // ignore invalid geometry
        }
      });
    }

    // Abrigos
    if (layers.abrigos) {
      data.abrigos.forEach((a) => {
        const marker = L.circleMarker([Number(a.latitude), Number(a.longitude)], {
          radius: 8,
          color: '#15803D',
          fillColor: '#16A34A',
          fillOpacity: 0.9,
          weight: 2,
        });
        marker.bindTooltip(`Abrigo ${String(a.codigo)}: ${String(a.nome)}`);
        marker.on('click', () => {
          const cap = Number(a.capacidade_operacional ?? 0);
          const oc = Number(a.ocupacao_atual ?? 0);
          setSelected({
            titulo: `${String(a.codigo)} — ${String(a.nome)}`,
            tipo: 'Abrigo Temporário',
            detalhes: [
              `Bairro: ${String(a.bairro ?? '—')}`,
              `Ocupação: ${oc} / ${cap} pessoas (${cap > 0 ? Math.round((oc / cap) * 100) : 0}%)`,
              `Vagas disponíveis: ${cap - oc}`,
              `Situação: ${String(a.situacao ?? '—')}`,
            ],
          });
        });
        marker.addTo(group);
      });
    }

    // Instalações críticas
    if (layers.instalacoes) {
      data.instalacoes.forEach((ic) => {
        const marker = L.circleMarker([Number(ic.latitude), Number(ic.longitude)], {
          radius: 6,
          color: '#0B2545',
          fillColor: '#FFFFFF',
          fillOpacity: 1,
          weight: 2.5,
        });
        marker.bindTooltip(`${String(ic.codigo)}: ${String(ic.nome)}`);
        marker.on('click', () => {
          setSelected({
            titulo: `${String(ic.codigo)} — ${String(ic.nome)}`,
            tipo: `Instalação Crítica · ${String(ic.tipologia)}`,
            detalhes: [
              `Criticidade: ${String(ic.criticidade)}`,
              `Condição operacional: ${String(ic.condicao_operacional)}`,
              `Bairro: ${String(ic.bairro ?? '—')}`,
              `Coordenadas: ${Number(ic.latitude).toFixed(5)}, ${Number(ic.longitude).toFixed(5)}`,
            ],
          });
        });
        marker.addTo(group);
      });
    }

    // Equipes
    if (layers.equipes) {
      data.equipes.forEach((eq) => {
        const marker = L.circleMarker([Number(eq.latitude), Number(eq.longitude)], {
          radius: 7,
          color: '#1D4E89',
          fillColor: '#2563EB',
          fillOpacity: 0.9,
          weight: 2,
        });
        marker.bindTooltip(`Equipe ${String(eq.codigo)}: ${String(eq.nome)}`);
        marker.on('click', () => {
          setSelected({
            titulo: `${String(eq.codigo)} — ${String(eq.nome)}`,
            tipo: 'Equipe Operacional',
            detalhes: [
              `Status: ${String(eq.status_operacional)}`,
              `Evento alocado: ${String(eq.evento_codigo ?? 'Reserva / Sem evento')}`,
              `Coordenadas: ${Number(eq.latitude).toFixed(5)}, ${Number(eq.longitude).toFixed(5)}`,
            ],
          });
        });
        marker.addTo(group);
      });
    }

    // Eventos ativos
    if (layers.eventos) {
      data.eventos.forEach((ev) => {
        const grav = String(ev.gravidade ?? 'MODERADA');
        const fill = grav === 'CRITICA' ? '#B91C1C' : grav === 'ALTA' ? '#C2410C' : grav === 'MODERADA' ? '#B45309' : '#15803D';
        const marker = L.circleMarker([Number(ev.latitude), Number(ev.longitude)], {
          radius: 10,
          color: '#FFFFFF',
          fillColor: fill,
          fillOpacity: 0.95,
          weight: 2.5,
        });
        marker.bindTooltip(`${String(ev.codigo)}: ${String(ev.titulo)}`);
        marker.on('click', () => {
          const evPt = turf.point([Number(ev.longitude), Number(ev.latitude)]);
          let nearestAbrigo = 'N/A';
          let minAbrigoDist = Infinity;
          data.abrigos.forEach((a) => {
            const d = turf.distance(evPt, turf.point([Number(a.longitude), Number(a.latitude)]), { units: 'kilometers' });
            if (d < minAbrigoDist) {
              minAbrigoDist = d;
              nearestAbrigo = `${String(a.codigo)} (${d.toFixed(2)} km)`;
            }
          });
          let nearestEq = 'N/A';
          let minEqDist = Infinity;
          data.equipes.forEach((eq) => {
            const d = turf.distance(evPt, turf.point([Number(eq.longitude), Number(eq.latitude)]), { units: 'kilometers' });
            if (d < minEqDist) {
              minEqDist = d;
              nearestEq = `${String(eq.codigo)} (${d.toFixed(2)} km)`;
            }
          });
          setSelected({
            titulo: `${String(ev.codigo)} — ${String(ev.titulo)}`,
            tipo: `Evento · ${String(ev.natureza)} (${grav})`,
            detalhes: [
              `COBRADE: ${String(ev.cobrade_codigo ?? '—')} · CODAR: ${String(ev.codar_codigo ?? '—')}`,
              `Pessoas afetadas: ${Number(ev.pessoas_afetadas ?? 0)}`,
              `Abrigo mais próximo (Turf.js): ${nearestAbrigo}`,
              `Equipe mais próxima (Turf.js): ${nearestEq}`,
              `Coordenadas: ${Number(ev.latitude).toFixed(5)}, ${Number(ev.longitude).toFixed(5)}`,
            ],
          });
        });
        marker.addTo(group);
      });
    }
  }, [data, layers]);

  const handleImportGeoJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportMsg(null);
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as GeoJSON.FeatureCollection | GeoJSON.Feature;
      const features = parsed.type === 'FeatureCollection' ? parsed.features : [parsed];
      let added = 0;
      for (const f of features) {
        if (f.geometry?.type === 'Polygon' || f.geometry?.type === 'MultiPolygon') {
          await apiFetch('/api/crud/setores_risco', {
            method: 'POST',
            body: JSON.stringify({
              codigo: `SR-IMP-${String(Date.now()).slice(-4)}-${added + 1}`,
              nome: String(f.properties?.nome ?? f.properties?.name ?? file.name),
              tipo_risco: String(f.properties?.tipo_risco ?? 'Importado GIS'),
              grau_risco: String(f.properties?.grau_risco ?? 'R3_ALTO'),
              bairro: String(f.properties?.bairro ?? 'Importado'),
              populacao_estimada: Number(f.properties?.populacao_estimada ?? 0),
              fonte: `GeoJSON: ${file.name}`,
              geojson_geometry: JSON.stringify(f.geometry),
            }),
          });
          added += 1;
        }
      }
      setImportMsg(`${added} polígono(s) GeoJSON importados para o banco local.`);
      await loadData();
    } catch (err) {
      setImportMsg(`Erro ao importar GeoJSON: ${err instanceof Error ? err.message : 'arquivo inválido'}`);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Geoprocessamento e Mapas de Risco (SIG)</h1>
          <p className="mt-1 text-sm text-slate-600">
            Leaflet + Turf.js · Operação local offline (grade cartográfica) com camadas GeoJSON persistidas em SQLite
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setUseOnlineTiles((v) => !v)}
            className={`rounded-md border px-3 py-2 text-xs font-medium cursor-pointer ${
              useOnlineTiles
                ? 'border-[#1D4E89] bg-[#1D4E89] text-white'
                : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            {useOnlineTiles ? 'Mapa Base: OSM Online' : 'Mapa Base: Grade Offline'}
          </button>
          <label className="inline-flex items-center gap-1.5 rounded-md bg-[#0B2545] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#133661] cursor-pointer">
            <Upload className="h-3.5 w-3.5" />
            Importar GeoJSON
            <input type="file" accept=".geojson,.json" onChange={handleImportGeoJson} className="hidden" />
          </label>
        </div>
      </div>

      {importMsg && (
        <div className="rounded-lg border border-blue-200 bg-blue-50 px-4 py-2.5 text-xs text-blue-900">{importMsg}</div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-4 gap-4">
        <div className="lg:col-span-3 overflow-hidden rounded-lg border border-slate-200 bg-white">
          <div ref={mapElRef} className="h-[540px] w-full" />
        </div>

        <div className="space-y-4">
          {/* Controle de Camadas */}
          <div className="rounded-lg border border-slate-200 bg-white p-4">
            <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <Layers className="h-4 w-4 text-[#0B2545]" />
              Camadas Operacionais
            </div>
            <div className="mt-3 space-y-2 text-xs">
              {[
                ['setoresRisco', 'Setores de Risco (GeoJSON)', '#B91C1C'],
                ['eventos', 'Eventos Ativos (DCM)', '#C2410C'],
                ['abrigos', 'Abrigos Temporários', '#15803D'],
                ['equipes', 'Equipes Operacionais', '#1D4E89'],
                ['instalacoes', 'Instalações Críticas', '#0B2545'],
              ].map(([k, label, color]) => (
                <label key={k} className="flex items-center justify-between py-1 cursor-pointer">
                  <span className="flex items-center gap-2 text-slate-700">
                    <span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: color }} />
                    {label}
                  </span>
                  <input
                    type="checkbox"
                    checked={layers[k as keyof typeof layers]}
                    onChange={(e) => setLayers((prev) => ({ ...prev, [k]: e.target.checked }))}
                  />
                </label>
              ))}
            </div>
            <div className="mt-3 border-t border-slate-100 pt-2 text-[11px] text-slate-500">
              Referência: WGS84 / SIRGAS 2000 · Análise espacial: Turf.js
            </div>
          </div>

          {/* Painel de Análise Espacial */}
          <div className="rounded-lg border border-slate-200 bg-white p-4">
            <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <Compass className="h-4 w-4 text-[#0B2545]" />
              Inspeção Espacial
            </div>
            {selected ? (
              <div className="mt-3 space-y-2">
                <p className="text-xs font-semibold text-[#0B2545]">{selected.tipo}</p>
                <p className="text-sm font-bold text-slate-900">{selected.titulo}</p>
                <ul className="mt-2 space-y-1.5 text-xs text-slate-700 border-t border-slate-100 pt-2">
                  {selected.detalhes.map((d, idx) => (
                    <li key={idx}>{d}</li>
                  ))}
                </ul>
              </div>
            ) : (
              <p className="mt-3 text-xs text-slate-500">
                Clique em qualquer evento, abrigo, equipe, instalação ou polígono de risco no mapa para executar cálculo de área, interseção e distância mais próxima.
              </p>
            )}
          </div>

          {/* Resumo dos Setores */}
          {data && (
            <div className="rounded-lg border border-slate-200 bg-white p-4">
              <p className="text-xs font-bold text-slate-900">Setores de Risco ({data.setoresRisco.length})</p>
              <div className="mt-2 divide-y divide-slate-100 text-xs">
                {data.setoresRisco.slice(0, 5).map((s) => (
                  <div key={String(s.id)} className="flex items-center justify-between py-1.5">
                    <span className="font-mono text-slate-700">{String(s.codigo)}</span>
                    <StatusText value={s.grau_risco} />
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
