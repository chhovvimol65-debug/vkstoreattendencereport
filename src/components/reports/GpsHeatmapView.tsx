import React, { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {
  MapPin,
  Flame,
  Layers,
  Crosshair,
  UserCheck,
  TrendingUp,
  Info,
} from 'lucide-react';
import { AttendanceRecord, SystemSettings } from '../../types';
import { formatClockString12h } from '../../services/shifts';

interface GpsHeatmapViewProps {
  attendance: AttendanceRecord[];
  settings?: SystemSettings;
}

export const GpsHeatmapView: React.FC<GpsHeatmapViewProps> = ({
  attendance,
  settings,
}) => {
  const mapContainerRef = useRef<HTMLDivElement>(null);
  const mapInstanceRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);

  const [mapMode, setMapMode] = useState<'heatmap' | 'markers' | 'both'>('heatmap');
  const [selectedRecord, setSelectedRecord] = useState<AttendanceRecord | null>(null);

  const storeLat = parseFloat(settings?.Store_Latitude || '11.5564') || 11.5564;
  const storeLng = parseFloat(settings?.Store_Longitude || '104.9282') || 104.9282;
  const allowedRadius = parseFloat(settings?.Allowed_Radius_Meters || '150') || 150;

  // Filter records that have valid coordinates
  const geoRecords = attendance.filter(
    (r) =>
      r.latitude != null &&
      r.longitude != null &&
      !isNaN(r.latitude) &&
      !isNaN(r.longitude)
  );

  // Group check-ins into clusters/hotspots (within ~30 meters of each other)
  const hotspots: {
    name: string;
    lat: number;
    lng: number;
    count: number;
    records: AttendanceRecord[];
    avgDistance: number;
  }[] = [];

  geoRecords.forEach((r) => {
    const lat = r.latitude!;
    const lng = r.longitude!;
    // Check if fits into existing cluster (within ~0.0003 deg ~ 30 meters)
    const existing = hotspots.find(
      (h) => Math.abs(h.lat - lat) < 0.00035 && Math.abs(h.lng - lng) < 0.00035
    );

    if (existing) {
      existing.count += 1;
      existing.records.push(r);
      existing.avgDistance = Math.round(
        (existing.avgDistance * (existing.count - 1) + (r.distance_meters || 0)) / existing.count
      );
    } else {
      hotspots.push({
        name:
          (r.distance_meters || 0) <= allowedRadius
            ? `បរិវេណហាង (Store Zone #${hotspots.length + 1})`
            : `ទីតាំងក្រៅកាំ #${hotspots.length + 1}`,
        lat,
        lng,
        count: 1,
        records: [r],
        avgDistance: r.distance_meters || 0,
      });
    }
  });

  // Sort hotspots by clock-in frequency
  hotspots.sort((a, b) => b.count - a.count);

  // Initialize and update Leaflet Map
  useEffect(() => {
    if (!mapContainerRef.current) return;

    // Create map if not yet initialized
    if (!mapInstanceRef.current) {
      const map = L.map(mapContainerRef.current, {
        center: [storeLat, storeLng],
        zoom: 17,
        zoomControl: true,
      });

      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}.png', {
        attribution: '&copy; OpenStreetMap contributors',
        maxZoom: 19,
      }).addTo(map);

      const layerGroup = L.layerGroup().addTo(map);
      mapInstanceRef.current = map;
      layerGroupRef.current = layerGroup;
    }

    const map = mapInstanceRef.current;
    const layerGroup = layerGroupRef.current;
    if (!map || !layerGroup) return;

    // Clear previous layers
    layerGroup.clearLayers();

    // 1. Store Perimeter Allowed Radius Circle
    const storeCircle = L.circle([storeLat, storeLng], {
      radius: allowedRadius,
      color: '#4f46e5',
      fillColor: '#6366f1',
      fillOpacity: 0.12,
      weight: 2,
      dashArray: '6, 6',
    });
    storeCircle.bindTooltip(
      `<strong>${settings?.Store_Name || 'VK Store'}</strong><br/>កាំអនុញ្ញាត: ${allowedRadius} ម៉ែត្រ`,
      { permanent: false, direction: 'top' }
    );
    layerGroup.addLayer(storeCircle);

    // 2. Store Landmark Pin
    const storeIcon = L.divIcon({
      className: 'store-pin-marker',
      html: `
        <div style="
          width: 34px;
          height: 34px;
          background: linear-gradient(135deg, #4f46e5, #3730a3);
          border: 3px solid #ffffff;
          border-radius: 50%;
          display: flex;
          align-items: center;
          justify-content: center;
          color: white;
          box-shadow: 0 4px 12px rgba(79,70,229,0.5);
          font-weight: 800;
          font-size: 14px;
        ">
          🏢
        </div>
      `,
      iconSize: [34, 34],
      iconAnchor: [17, 17],
    });

    const storeMarker = L.marker([storeLat, storeLng], { icon: storeIcon });
    storeMarker.bindPopup(`
      <div style="font-family: system-ui, sans-serif; font-size: 13px; line-height: 1.5;">
        <strong style="color: #4f46e5; font-size: 14px;">${settings?.Store_Name || 'VK Store'}</strong><br/>
        <span style="color: #64748b;">ទីតាំងគោលដៅចុះវត្តមាន</span><br/>
        <div style="margin-top: 4px; font-size: 12px; font-family: monospace;">
          ${storeLat.toFixed(6)}, ${storeLng.toFixed(6)}
        </div>
      </div>
    `);
    layerGroup.addLayer(storeMarker);

    // 3. Render Heatmap Rings or Markers
    geoRecords.forEach((r) => {
      const lat = r.latitude!;
      const lng = r.longitude!;
      const isWithin = (r.distance_meters || 0) <= allowedRadius;

      if (mapMode === 'heatmap' || mapMode === 'both') {
        // Multi-level radial heat halo
        const outerHalo = L.circleMarker([lat, lng], {
          radius: 28,
          fillColor: isWithin ? '#10b981' : '#f43f5e',
          color: 'transparent',
          fillOpacity: 0.18,
          weight: 0,
        });
        layerGroup.addLayer(outerHalo);

        const midHalo = L.circleMarker([lat, lng], {
          radius: 16,
          fillColor: isWithin ? '#059669' : '#e11d48',
          color: 'transparent',
          fillOpacity: 0.35,
          weight: 0,
        });
        layerGroup.addLayer(midHalo);
      }

      if (mapMode === 'markers' || mapMode === 'both') {
        const pointMarker = L.circleMarker([lat, lng], {
          radius: 6,
          fillColor: '#ffffff',
          color: isWithin ? '#059669' : '#dc2626',
          fillOpacity: 1,
          weight: 3,
        });

        pointMarker.on('click', () => {
          setSelectedRecord(r);
        });

        pointMarker.bindTooltip(
          `<strong>${r.emp_name || r.emp_id}</strong> (${formatClockString12h(r.check_in)})<br/>ចម្ងាយ: ${r.distance_meters ?? '—'}m`,
          { direction: 'top' }
        );
        layerGroup.addLayer(pointMarker);
      }
    });

    // Invalidate size on tab display to fix leaflet sizing glitches
    setTimeout(() => {
      map.invalidateSize();
    }, 150);
  }, [mapMode, geoRecords.length, storeLat, storeLng, allowedRadius]);

  const handleCenterStore = () => {
    if (mapInstanceRef.current) {
      mapInstanceRef.current.setView([storeLat, storeLng], 17, { animate: true });
    }
  };

  const handleCenterHotspot = (lat: number, lng: number) => {
    if (mapInstanceRef.current) {
      mapInstanceRef.current.setView([lat, lng], 18, { animate: true });
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Banner & Control Bar */}
      <div className="bg-white p-5 rounded-3xl border border-slate-200/80 shadow-xs flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div>
          <h3 className="font-bold text-slate-900 text-base sm:text-lg flex items-center gap-2">
            <Flame className="w-5 h-5 text-rose-500" />
            <span>ផែនទីកម្តៅ GPS &amp; Hotspots វត្តមាន (Geographical Heatmap)</span>
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            វិភាគទីតាំងដែលបុគ្គលិកនិយមកត់ត្រាម៉ោងចូលធ្វើការ (Clock-In) ដើម្បីកំណត់ចំណុចប្រមូលផ្តុំ (Hotspots)
          </p>
        </div>

        {/* Display Controls */}
        <div className="flex items-center gap-2 flex-wrap">
          <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl border border-slate-200 text-xs font-semibold">
            <button
              onClick={() => setMapMode('heatmap')}
              className={`px-3 py-1.5 rounded-lg transition-all ${
                mapMode === 'heatmap'
                  ? 'bg-white text-rose-600 shadow-xs font-bold'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              ផែនទីកម្តៅ (Heat)
            </button>
            <button
              onClick={() => setMapMode('markers')}
              className={`px-3 py-1.5 rounded-lg transition-all ${
                mapMode === 'markers'
                  ? 'bg-white text-indigo-600 shadow-xs font-bold'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              ចំណុចបុគ្គលិក (Pins)
            </button>
            <button
              onClick={() => setMapMode('both')}
              className={`px-3 py-1.5 rounded-lg transition-all ${
                mapMode === 'both'
                  ? 'bg-white text-emerald-600 shadow-xs font-bold'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              រួមបញ្ចូលគ្នា (Both)
            </button>
          </div>

          <button
            onClick={handleCenterStore}
            className="p-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 transition-colors"
            title="តម្រង់ចំកណ្តាលហាង"
          >
            <Crosshair className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Map & Analytics Split */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Interactive Leaflet Map Container (8 columns) */}
        <div className="lg:col-span-8 bg-white rounded-3xl border border-slate-200/80 shadow-xs overflow-hidden flex flex-col">
          <div className="p-3.5 border-b border-slate-100 flex items-center justify-between bg-slate-50/50">
            <div className="flex items-center gap-2 text-xs font-bold text-slate-700">
              <MapPin className="w-4 h-4 text-indigo-600" />
              <span>ផែនទីផ្កាយរណប OpenStreetMap · កាំសុវត្ថិភាព {allowedRadius}m</span>
            </div>
            <div className="flex items-center gap-3 text-xs">
              <span className="flex items-center gap-1.5 text-emerald-700">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 shadow-xs" />
                <span>ក្នុងកាំហាង ({geoRecords.filter((r) => (r.distance_meters || 0) <= allowedRadius).length})</span>
              </span>
              <span className="flex items-center gap-1.5 text-rose-700">
                <span className="w-2.5 h-2.5 rounded-full bg-rose-500 shadow-xs" />
                <span>ក្រៅកាំ ({geoRecords.filter((r) => (r.distance_meters || 0) > allowedRadius).length})</span>
              </span>
            </div>
          </div>

          {/* Leaflet Map Div */}
          <div className="w-full h-[460px] relative z-10" ref={mapContainerRef} />

          {/* Map Footer Note */}
          <div className="p-3 bg-slate-50 border-t border-slate-100 text-xs text-slate-500 flex flex-wrap items-center justify-between gap-2">
            <span className="flex items-center gap-1">
              <Info className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
              <span>ចុចលើចំណុច Marker ដើម្បីពិនិត្យមើលព័ត៌មានលម្អិតរបស់បុគ្គលិក</span>
            </span>
            <span className="font-mono font-semibold">
              កូអរដោនេគោល: {storeLat.toFixed(4)}, {storeLng.toFixed(4)}
            </span>
          </div>
        </div>

        {/* Side Hotspot Analytics & Ranked Clusters (4 columns) */}
        <div className="lg:col-span-4 space-y-4">
          {/* Hotspot Clusters List */}
          <div className="bg-white p-5 rounded-3xl border border-slate-200/80 shadow-xs space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h4 className="font-bold text-slate-900 text-sm flex items-center gap-2">
                <Flame className="w-4 h-4 text-rose-500" />
                <span>ចំណុច Hotspots ញឹកញាប់បំផុត</span>
              </h4>
              <span className="text-xs font-mono font-bold text-indigo-600 bg-indigo-50 px-2 py-0.5 rounded-md">
                {hotspots.length} ចំណុច
              </span>
            </div>

            <div className="space-y-2.5 max-h-[300px] overflow-y-auto pr-1">
              {hotspots.length > 0 ? (
                hotspots.map((spot, idx) => (
                  <button
                    key={idx}
                    onClick={() => handleCenterHotspot(spot.lat, spot.lng)}
                    className="w-full text-left p-3 rounded-2xl bg-slate-50 hover:bg-indigo-50/70 border border-slate-100 hover:border-indigo-200 transition-all cursor-pointer group"
                  >
                    <div className="flex items-center justify-between">
                      <div className="font-bold text-xs sm:text-sm text-slate-800 group-hover:text-indigo-700">
                        {idx === 0 ? '🏆 ' : ''}
                        {spot.name}
                      </div>
                      <span className="font-mono text-xs font-extrabold text-rose-600 bg-rose-50 px-2 py-0.5 rounded-full border border-rose-100">
                        {spot.count} ដង
                      </span>
                    </div>
                    <div className="text-xs text-slate-500 mt-1 flex flex-wrap items-center justify-between gap-1 font-mono">
                      <span>ចម្ងាយមធ្យម: ~{spot.avgDistance}m</span>
                      <span className="text-indigo-600 font-semibold group-hover:underline">
                        មើលទីតាំង →
                      </span>
                    </div>
                  </button>
                ))
              ) : (
                <div className="py-8 text-center text-xs text-slate-400">
                  មិនទាន់មានទិន្នន័យកូអរដោនេ GPS គ្រប់គ្រាន់
                </div>
              )}
            </div>
          </div>

          {/* Selected Record Detail Popup Card */}
          {selectedRecord ? (
            <div className="bg-gradient-to-br from-indigo-50 via-white to-white p-5 rounded-3xl border border-indigo-200 shadow-sm space-y-3">
              <div className="flex items-center justify-between border-b border-indigo-100 pb-2">
                <div className="flex items-center gap-2">
                  <UserCheck className="w-4 h-4 text-indigo-600" />
                  <span className="font-bold text-xs text-indigo-900">
                    កំណត់ត្រាដែលបានជ្រើសរើស
                  </span>
                </div>
                <span className="font-mono text-xs text-indigo-600 font-bold">
                  {selectedRecord.log_id}
                </span>
              </div>

              <div className="space-y-1.5 text-xs">
                <div>
                  <span className="text-slate-500">បុគ្គលិក: </span>
                  <strong className="text-slate-900">{selectedRecord.emp_name}</strong>
                  <span className="text-slate-400 font-mono"> ({selectedRecord.emp_id})</span>
                </div>
                <div>
                  <span className="text-slate-500">ម៉ោង Check-In: </span>
                  <strong className="font-mono text-slate-800">
                    {formatClockString12h(selectedRecord.check_in)}
                  </strong>
                  <span className="text-slate-400 font-mono"> · {selectedRecord.date}</span>
                </div>
                <div>
                  <span className="text-slate-500">ចម្ងាយពីហាង: </span>
                  <strong
                    className={`font-mono ${
                      (selectedRecord.distance_meters || 0) <= allowedRadius
                        ? 'text-emerald-600'
                        : 'text-rose-600'
                    }`}
                  >
                    {selectedRecord.distance_meters ?? '—'} ម៉ែត្រ
                  </strong>
                </div>
                <div className="font-mono text-xs text-slate-500">
                  GPS: {selectedRecord.latitude?.toFixed(6)}, {selectedRecord.longitude?.toFixed(6)}
                </div>
              </div>
            </div>
          ) : (
            <div className="p-4 rounded-3xl bg-slate-50 border border-slate-200 text-xs text-slate-500 text-center">
              💡 ចុចលើចំណុច Pin នៅលើផែនទីដើម្បីមើលព័ត៌មានលម្អិតរបស់បុគ្គលិកនៅទីនោះ។
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
