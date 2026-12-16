"use client";

import React, { useMemo } from "react";
import L from "leaflet";
import { Marker, Popup, useMap } from "react-leaflet";
import type { MapReportMarker } from "@/lib/map/map-types";
import { clusterMapMarkers, getIssueCategoryStyle } from "@/lib/map/map-utils";
import { ReportPopup } from "./ReportPopup";

function createReportPinIcon(color: string): L.DivIcon {
  return L.divIcon({
    className: "signalsense-pin-icon",
    html: `<span style="display:block;width:16px;height:16px;border-radius:9999px;background:${color};border:2.5px solid #ffffff;box-shadow:0 1px 4px rgba(15,23,42,0.4);"></span>`,
    iconSize: [16, 16],
    iconAnchor: [8, 8],
    popupAnchor: [0, -10],
  });
}

function createClusterIcon(count: number): L.DivIcon {
  return L.divIcon({
    className: "signalsense-cluster-icon",
    html: `<span style="display:flex;align-items:center;justify-content:center;width:30px;height:30px;border-radius:9999px;background:#0f172a;color:#ffffff;font-size:12px;font-weight:700;border:2.5px solid #ffffff;box-shadow:0 2px 6px rgba(15,23,42,0.45);">${count}</span>`,
    iconSize: [30, 30],
    iconAnchor: [15, 15],
  });
}

export function MapMarkers({
  markers,
  zoom,
}: {
  markers: MapReportMarker[];
  zoom: number;
}) {
  const map = useMap();

  const clusters = useMemo(() => clusterMapMarkers(markers, zoom), [markers, zoom]);

  return (
    <>
      {clusters.map((item) => {
        if (item.isCluster) {
          return (
            <Marker
              key={item.clusterId}
              position={[item.latitude, item.longitude]}
              icon={createClusterIcon(item.count)}
              eventHandlers={{
                click: () => {
                  map.setView([item.latitude, item.longitude], Math.min(zoom + 3, 15), {
                    animate: false,
                  });
                },
              }}
            >
              <Popup>
                <div className="w-56 space-y-1.5 text-xs text-slate-700">
                  <div className="font-semibold text-slate-900">
                    {item.count} Community Reports Nearby
                  </div>
                  <p className="text-[11px] text-slate-500">
                    Click to zoom in or inspect the latest areas in this cluster:
                  </p>
                  <ul className="space-y-1 border-t border-slate-100 pt-1.5">
                    {item.markers.slice(0, 4).map((m) => (
                      <li key={m.id} className="truncate">
                        • <strong>{m.operator}</strong> — {m.issueCategory} ({m.area})
                      </li>
                    ))}
                  </ul>
                </div>
              </Popup>
            </Marker>
          );
        }

        const marker = item.markers[0];
        const style = getIssueCategoryStyle(marker.issueCategory);

        return (
          <Marker
            key={marker.id}
            position={[marker.latitude, marker.longitude]}
            icon={createReportPinIcon(style.color)}
          >
            <Popup maxWidth={300}>
              <ReportPopup marker={marker} />
            </Popup>
          </Marker>
        );
      })}
    </>
  );
}
