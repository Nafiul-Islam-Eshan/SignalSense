"use client";

import "leaflet/dist/leaflet.css";
import React, { useEffect, useMemo, useState } from "react";
import L from "leaflet";
import { Circle, CircleMarker, MapContainer, Popup, TileLayer, useMap, useMapEvents } from "react-leaflet";
import type { MapReportMarker } from "@/lib/map/map-types";
import { MapMarkers } from "./MapMarkers";

const DEFAULT_CENTER: [number, number] = [23.8103, 90.4125];
const DEFAULT_ZOOM = 7;

function MapViewportController({
  markers,
  userLocation,
  recenterNonce,
  onZoomChange,
}: {
  markers: MapReportMarker[];
  userLocation: { latitude: number; longitude: number } | null;
  recenterNonce: number;
  onZoomChange: (zoom: number) => void;
}) {
  const map = useMap();

  useMapEvents({
    zoomend: () => {
      onZoomChange(map.getZoom());
    },
  });

  // Fit bounds when markers change (unless user explicitly requested recenter)
  useEffect(() => {
    if (!map.getPane("mapPane")) return;

    if (userLocation && recenterNonce > 0) {
      map.setView([userLocation.latitude, userLocation.longitude], 12, {
        animate: false,
      });
      return;
    }

    if (markers.length === 1) {
      map.setView([markers[0].latitude, markers[0].longitude], 12, {
        animate: false,
      });
      return;
    }

    if (markers.length > 1) {
      const bounds = L.latLngBounds(
        markers.map((m) => [m.latitude, m.longitude] as [number, number])
      );
      map.fitBounds(bounds, { padding: [48, 48], maxZoom: 13, animate: false });
    }
  }, [map, markers, userLocation, recenterNonce]);

  useEffect(() => {
    return () => {
      try {
        map.stop();
      } catch {
        // Ignore teardown errors if map already destroyed
      }
    };
  }, [map]);

  return null;
}

export default function NetworkMap({
  markers,
  userLocation,
  recenterNonce,
}: {
  markers: MapReportMarker[];
  userLocation: { latitude: number; longitude: number } | null;
  recenterNonce: number;
}) {
  const [zoom, setZoom] = useState(DEFAULT_ZOOM);

  const initialCenter = useMemo<[number, number]>(() => {
    if (userLocation) return [userLocation.latitude, userLocation.longitude];
    if (markers.length > 0) return [markers[0].latitude, markers[0].longitude];
    return DEFAULT_CENTER;
  }, [markers, userLocation]);

  return (
    <div
      className="relative h-[420px] sm:h-[520px] w-full overflow-hidden rounded-xl border border-slate-200 bg-slate-100"
      style={{ minHeight: "420px" }}
    >
      <MapContainer
        center={initialCenter}
        zoom={DEFAULT_ZOOM}
        minZoom={2}
        maxZoom={17}
        zoomAnimation={false}
        scrollWheelZoom={true}
        className="h-full w-full z-0"
        style={{ height: "460px", width: "100%" }}
      >
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />

        <MapViewportController
          markers={markers}
          userLocation={userLocation}
          recenterNonce={recenterNonce}
          onZoomChange={setZoom}
        />

        <MapMarkers markers={markers} zoom={zoom} />

        {userLocation && (
          <>
            <Circle
              center={[userLocation.latitude, userLocation.longitude]}
              radius={800}
              pathOptions={{
                color: "#0284c7",
                fillColor: "#38bdf8",
                fillOpacity: 0.12,
                weight: 1.5,
              }}
            />
            <CircleMarker
              center={[userLocation.latitude, userLocation.longitude]}
              radius={7}
              pathOptions={{
                color: "#ffffff",
                fillColor: "#0284c7",
                fillOpacity: 1,
                weight: 2.5,
              }}
            >
              <Popup>
                <div className="text-xs text-slate-700">
                  <strong className="text-slate-900">Your Approximate Location</strong>
                  <p className="mt-0.5 text-[11px] text-slate-500">
                    Displayed locally in your browser only (~1 km area). Never uploaded to
                    the server automatically.
                  </p>
                </div>
              </Popup>
            </CircleMarker>
          </>
        )}
      </MapContainer>
    </div>
  );
}
