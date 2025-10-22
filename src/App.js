import React, { useState, useEffect } from "react";
import { MapContainer, TileLayer, Marker, Popup, useMap, Tooltip } from "react-leaflet";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import * as XLSX from "xlsx";
import { saveAs } from "file-saver";

// Firebase imports
import { initializeApp } from "firebase/app";
import { 
  getFirestore, 
  collection, 
  query, 
  orderBy, 
  limit,
  onSnapshot,
  addDoc,
  serverTimestamp 
} from "firebase/firestore";

// Firebase configuration
/*const firebaseConfig = {
  apiKey: "AIzaSyAl9JNjCwP81ItFNLh6IPTSaLbwDuo4yLc",
  authDomain: "landslide-22ea8.firebaseapp.com",
  projectId: "landslide-22ea8",
  storageBucket: "landslide-22ea8.firebasestorage.app",
  messagingSenderId: "537863485307",
  appId: "1:537863485307:web:fc17cf16f488f876282fde",
  measurementId: "G-ZF7WFCENX9"
}; */

const firebaseConfig = {
  apiKey: "AIzaSyCLgkkMaxo1JruOdRMepZJrTXp4Y5aNXrQ",
  authDomain: "landslide-41993.firebaseapp.com",
  projectId: "landslide-41993",
  storageBucket: "landslide-41993.firebasestorage.app",
  messagingSenderId: "1014809043049",
  appId: "1:1014809043049:web:8a10adac72cf49347e42f8",
  measurementId: "G-HV0C2S2CDJ"
};

const app = initializeApp(firebaseConfig);
const db = getFirestore(app);

// Fix Leaflet icons
delete L.Icon.Default.prototype._getIconUrl;
L.Icon.Default.mergeOptions({
  iconRetinaUrl: "https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/images/marker-icon-2x.png",
  iconUrl: "https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/images/marker-icon.png",
  shadowUrl: "https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/images/marker-shadow.png",
});

function FitToMarker({ latlng }) {
  const map = useMap();
  useEffect(() => {
    if (latlng) map.setView(latlng, 12, { animate: true });
  }, [latlng, map]);
  return null;
}

const DEFAULT_SENSORS = [
  { id: "SN-001", name: "Bulathsinhala", lat: 6.6496, lng: 80.1780 },
  { id: "SN-002", name: "Rathnapura", lat: 6.7056, lng: 80.3847 },
  { id: "SN-003", name: "Nuwara Eliya Hill", lat: 6.9497, lng: 80.7895 },
];

export default function LandslideDashboard() {
  const [sensors, setSensors] = useState(DEFAULT_SENSORS);
  const [sensorReadings, setSensorReadings] = useState({});
  const [allReadings, setAllReadings] = useState([]);
  const [selectedSensorId, setSelectedSensorId] = useState(null);
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState({ id: "", name: "", lat: "", lng: "" });
  const [search, setSearch] = useState("");
  const [fitTo, setFitTo] = useState(null);
  const [showHistory, setShowHistory] = useState(false);
  const [historySensor, setHistorySensor] = useState(null);
  const [dateRange, setDateRange] = useState({ start: "", end: "" });

  // Real-time Firestore listener
  useEffect(() => {
    const q = query(collection(db, "sensor_readings"), orderBy("timestamp", "desc"));
    
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const readings = [];
      const latestBySensor = {};
      
      snapshot.forEach((docSnap) => {
        const data = docSnap.data();
        let moisture, tilt, rainfall, displacement, pressure, battery, timestamp, sensorId;
        
        // Handle REST API format from ESP32
        if (data.fields) {
          moisture = parseFloat(data.fields.soil_moisture?.doubleValue || 0);
          //tilt = parseInt(data.fields.tilt_detected?.integerValue || 0);
          tilt = parseFloat(data.fields.tilt_change?.doubleValue || data.fields.tilt_detected?.integerValue || 0);
          //rainfall = parseFloat(data.fields.rain_gauge?.doubleValue || 0);
          rainfall = parseFloat(data.fields.rainfall?.doubleValue || data.fields.rain_gauge?.doubleValue || 0);
          displacement = parseFloat(data.fields.displacement?.doubleValue || 0);
          pressure = parseFloat(data.fields.atmospheric_pressure?.doubleValue || 0) * 100;
          battery = parseFloat(data.fields.battery_percentage?.doubleValue || 0);
          sensorId = data.fields.sensor_id?.stringValue || "unknown";
          timestamp = data.fields.timestamp?.timestampValue || new Date().toISOString();
        } else {
          // Standard SDK format
          moisture = parseFloat(data.soil_moisture || 0);
          //tilt = parseInt(data.tilt_detected || 0);
          tilt = parseFloat(data.tilt_change || data.tilt_detected || 0);
          //rainfall = parseFloat(data.rain_gauge || 0);
          rainfall = parseFloat(data.rainfall || data.rain_gauge || 0);
          displacement = parseFloat(data.displacement || 0);
          //pressure = parseFloat(data.atmospheric_pressure || 0) * 100;
          pressure = parseFloat(data.pressure || data.atmospheric_pressure || 0);
          battery = parseFloat(data.battery_percentage || 0);
          sensorId = data.sensor_id || "unknown";
          timestamp = data.timestamp;
        }
        
        const reading = {
          id: docSnap.id,
          sensorId,
          moisture,
          tilt,
          rainfall,
          displacement,
          pressure,
          battery,
          timestamp,
          lastUpdated: formatTimestamp(timestamp),
        };
        
        readings.push(reading);
        if (!latestBySensor[sensorId] || new Date(timestamp) > new Date(latestBySensor[sensorId].timestamp)) {
          latestBySensor[sensorId] = reading;
        }
      });
      
      setAllReadings(readings);
      setSensorReadings(latestBySensor);
    }, (error) => console.error("Firestore error:", error));

    return () => unsubscribe();
  }, []);

  function formatTimestamp(ts) {
    if (!ts) return "N/A";
    try {
      if (typeof ts === 'string') return new Date(ts).toLocaleString();
      if (ts.seconds) return new Date(ts.seconds * 1000).toLocaleString();
      return new Date(ts).toLocaleString();
    } catch (e) {
      return "Invalid date";
    }
  }

  function handleAddSensor(e) {
    e.preventDefault();
    const id = form.id.trim();
    const name = form.name.trim();
    const lat = parseFloat(form.lat);
    const lng = parseFloat(form.lng);
    
    if (!id || !name || isNaN(lat) || isNaN(lng)) {
      alert("Please fill all fields correctly.");
      return;
    }
    if (sensors.some((s) => s.id === id)) {
      alert("Sensor ID already exists.");
      return;
    }
    
    const newSensor = { id, name, lat, lng };
    setSensors((prev) => [...prev, newSensor]);
    
    addDoc(collection(db, "sensors"), { ...newSensor, createdAt: serverTimestamp() })
      .catch((err) => console.error("Error saving sensor:", err));
    
    setForm({ id: "", name: "", lat: "", lng: "" });
    setAdding(false);
    setSelectedSensorId(id);
    setFitTo([lat, lng]);
  }

  function handleDeleteSensor(id) {
    if (!confirm("Delete this sensor?")) return;
    setSensors((prev) => prev.filter((x) => x.id !== id));
    if (selectedSensorId === id) setSelectedSensorId(null);
  }

  function getSensorReadings(id) {
    let readings = allReadings.filter(r => r.sensorId === id);
    
    // Apply date filter if both dates are set
    if (dateRange.start && dateRange.end) {
      const startDate = new Date(dateRange.start);
      const endDate = new Date(dateRange.end);
      endDate.setHours(23, 59, 59, 999); // Include the entire end date
      
      readings = readings.filter(r => {
        let readingDate;
        if (typeof r.timestamp === 'string') {
          readingDate = new Date(r.timestamp);
        } else if (r.timestamp.seconds) {
          readingDate = new Date(r.timestamp.seconds * 1000);
        } else {
          readingDate = new Date(r.timestamp);
        }
        return readingDate >= startDate && readingDate <= endDate;
      });
    }
    
    return readings;
  }

  function downloadHistoryExcel(id) {
    const readings = getSensorReadings(id);
    if (!readings.length) {
      alert("No history available.");
      return;
    }
    
    const data = readings.map(r => ({
      Timestamp: r.lastUpdated,
      "Moisture (%)": r.moisture,
      "Tilt": r.tilt,
      "Rainfall (mm)": r.rainfall,
      "Displacement (mm)": r.displacement,
      "Pressure (Pa)": r.pressure,
      "Battery (%)": r.battery,
    }));
    
    const ws = XLSX.utils.json_to_sheet(data);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "History");
    const buf = XLSX.write(wb, { bookType: "xlsx", type: "array" });
    saveAs(new Blob([buf]), `${id}_history.xlsx`);
  }

  const filtered = sensors.filter((s) =>
    `${s.id} ${s.name}`.toLowerCase().includes(search.toLowerCase())
  );

  function getCurrentReadings(id) {
    return sensorReadings[id] || {
      moisture: "--",
      tilt: "--",
      rainfall: "--",
      displacement: "--",
      pressure: "--",
      battery: "--",
      lastUpdated: "No data"
    };
  }

  return (
    <div style={{ fontFamily: "Arial", height: "100vh", display: "flex", flexDirection: "column" }}>
      <header style={{ padding: 12, background: "#0b1220", color: "white", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <h1 style={{ margin: 0, fontSize: 18 }}>Landslide Detection Dashboard</h1>
        <div style={{ display: "flex", gap: 8 }}>
          <div style={{ fontSize: 12, background: "#1a2332", padding: "6px 12px", borderRadius: 6 }}>
            Live: {allReadings.length} readings
          </div>
          <button onClick={() => setShowHistory(true)} style={{ padding: "8px 12px", borderRadius: 6, background: "#ffaa33", border: "none", cursor: "pointer" }}>History</button>
          <input placeholder="Search..." value={search} onChange={(e) => setSearch(e.target.value)} style={{ padding: 8, borderRadius: 6, width: 200 }} />
          <button onClick={() => setAdding(true)} style={{ padding: "8px 12px", borderRadius: 6, background: "#4f8cff", color: "white", border: "none", cursor: "pointer" }}>Add Sensor</button>
        </div>
      </header>

      <div style={{ display: "flex", flex: 1 }}>
        <aside style={{ width: 320, padding: 12, background: "#f6f8fb", overflowY: "auto" }}>
          <h3 style={{ marginTop: 0 }}>Sensors ({filtered.length})</h3>
          {filtered.map((s) => {
            const r = getCurrentReadings(s.id);
            return (
              <div key={s.id} style={{ padding: 10, marginBottom: 8, borderRadius: 8, background: s.id === selectedSensorId ? "#e7f0ff" : "white", border: "1px solid #e0e0e0" }}>
                <div style={{ display: "flex", justifyContent: "space-between" }}>
                  <div>
                    <strong>{s.name}</strong>
                    <div style={{ fontSize: 12, color: "#555" }}>{s.id}</div>
                    <div style={{ fontSize: 11, color: "#888" }}>Lat: {s.lat.toFixed(4)}, Lng: {s.lng.toFixed(4)}</div>
                    <div style={{ fontSize: 11, color: "#888" }}>Last: {r.lastUpdated}</div>
                    <div style={{ fontSize: 11, color: r.battery !== "--" && r.battery < 20 ? "#ff4444" : "#666", fontWeight: r.battery !== "--" && r.battery < 20 ? "bold" : "normal" }}>
                      🔋 Battery: {r.battery}%
                    </div>
                  </div>
                  <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                    <button onClick={() => { setSelectedSensorId(s.id); setFitTo([s.lat, s.lng]); }} style={{ padding: "6px 10px", borderRadius: 6, cursor: "pointer" }}>View</button>
                    <button onClick={() => handleDeleteSensor(s.id)} style={{ padding: "6px 10px", borderRadius: 6, background: "#ff6b6b", color: "white", border: "none", cursor: "pointer" }}>Delete</button>
                  </div>
                </div>
              </div>
            );
          })}
        </aside>

        <main style={{ flex: 1, position: "relative" }}>
          <MapContainer center={[7.8731, 80.7718]} zoom={7} style={{ height: "100%", width: "100%" }}>
            <TileLayer url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
            {filtered.map((s) => {
              const r = getCurrentReadings(s.id);
              return (
                <Marker key={s.id} position={[s.lat, s.lng]} eventHandlers={{ click: () => { setSelectedSensorId(s.id); setFitTo([s.lat, s.lng]); }}}>
                  <Tooltip permanent>{s.id}</Tooltip>
                  <Popup>
                    <div>
                      <strong>{s.name}</strong>
                      <div>Moisture: {r.moisture}%</div>
                      <div>Tilt: {typeof r.tilt === 'number' ? r.tilt.toFixed(2) : r.tilt}°</div>
                      <div>Rainfall: {r.rainfall} mm</div>
                      <div>Displacement: {r.displacement} mm</div>
                      <div>Pressure: {r.pressure} Pa</div>
                      <div style={{ color: r.battery !== "--" && r.battery < 20 ? "#ff4444" : "inherit", fontWeight: r.battery !== "--" && r.battery < 20 ? "bold" : "normal" }}>
                        Battery: {r.battery}%
                      </div>
                      <div style={{ fontSize: 11, color: "#666" }}>{r.lastUpdated}</div>
                    </div>
                  </Popup>
                </Marker>
              );
            })}
            <FitToMarker latlng={fitTo} />
          </MapContainer>

          {adding && (
            <div style={{ position: "absolute", top: "50%", left: "50%", transform: "translate(-50%, -50%)", width: 300, background: "white", borderRadius: 8, padding: 16, boxShadow: "0 4px 12px rgba(0,0,0,0.2)", zIndex: 1000 }}>
              <h4>Add Sensor</h4>
              <div>
                <input placeholder="Sensor ID" value={form.id} onChange={(e) => setForm(f => ({ ...f, id: e.target.value }))} style={{ width: "100%", padding: 8, marginBottom: 8, boxSizing: "border-box" }} />
                <input placeholder="Name" value={form.name} onChange={(e) => setForm(f => ({ ...f, name: e.target.value }))} style={{ width: "100%", padding: 8, marginBottom: 8, boxSizing: "border-box" }} />
                <input placeholder="Latitude" value={form.lat} onChange={(e) => setForm(f => ({ ...f, lat: e.target.value }))} style={{ width: "100%", padding: 8, marginBottom: 8, boxSizing: "border-box" }} />
                <input placeholder="Longitude" value={form.lng} onChange={(e) => setForm(f => ({ ...f, lng: e.target.value }))} style={{ width: "100%", padding: 8, marginBottom: 8, boxSizing: "border-box" }} />
                <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
                  <button onClick={() => setAdding(false)} style={{ padding: "8px 12px", borderRadius: 6, cursor: "pointer" }}>Cancel</button>
                  <button onClick={handleAddSensor} style={{ padding: "8px 12px", borderRadius: 6, background: "#2b8aef", color: "white", border: "none", cursor: "pointer" }}>Add</button>
                </div>
              </div>
            </div>
          )}

          {showHistory && (
            <div style={{ position: "absolute", top: "50%", left: "50%", transform: "translate(-50%, -50%)", width: historySensor ? 800 : 400, maxHeight: "80vh", background: "white", borderRadius: 8, padding: 16, boxShadow: "0 4px 12px rgba(0,0,0,0.2)", zIndex: 2000, overflowY: "auto" }}>
              {!historySensor ? (
                <>
                  <h4>Select Sensor</h4>
                  {sensors.map((s) => (
                    <div key={s.id} onClick={() => setHistorySensor(s.id)} style={{ padding: 10, cursor: "pointer", borderBottom: "1px solid #ddd" }}>
                      <strong>{s.name}</strong> ({s.id})
                    </div>
                  ))}
                  <button onClick={() => setShowHistory(false)} style={{ marginTop: 10, padding: "8px 12px", borderRadius: 6, cursor: "pointer" }}>Close</button>
                </>
              ) : (
                <>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
                    <h4 style={{ margin: 0 }}>History: {historySensor}</h4>
                    <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                      <div style={{ display: "flex", gap: 8, fontSize: 12 }}>
                        <div>
                          <label style={{ display: "block", marginBottom: 2 }}>From:</label>
                          <input 
                            type="date" 
                            value={dateRange.start} 
                            onChange={(e) => setDateRange(prev => ({ ...prev, start: e.target.value }))}
                            style={{ padding: "4px 8px", borderRadius: 4, border: "1px solid #ccc" }}
                          />
                        </div>
                        <div>
                          <label style={{ display: "block", marginBottom: 2 }}>To:</label>
                          <input 
                            type="date" 
                            value={dateRange.end} 
                            onChange={(e) => setDateRange(prev => ({ ...prev, end: e.target.value }))}
                            style={{ padding: "4px 8px", borderRadius: 4, border: "1px solid #ccc" }}
                          />
                        </div>
                        {(dateRange.start || dateRange.end) && (
                          <button 
                            onClick={() => setDateRange({ start: "", end: "" })} 
                            style={{ padding: "4px 8px", borderRadius: 4, cursor: "pointer", marginTop: 18, fontSize: 11 }}
                          >
                            Clear
                          </button>
                        )}
                      </div>
                      <button onClick={() => downloadHistoryExcel(historySensor)} style={{ padding: "6px 12px", borderRadius: 6, background: "#4CAF50", color: "white", border: "none", cursor: "pointer", marginTop: 18 }}>Download</button>
                    </div>
                  </div>
                  <table style={{ width: "100%", fontSize: 12, borderCollapse: "collapse" }}>
                    <thead>
                      <tr style={{ background: "#f0f0f0" }}>
                        <th style={{ border: "1px solid #ccc", padding: 6 }}>Time</th>
                        <th style={{ border: "1px solid #ccc", padding: 6 }}>Moisture (%)</th>
                        <th style={{ border: "1px solid #ccc", padding: 6 }}>Tilt</th>
                        <th style={{ border: "1px solid #ccc", padding: 6 }}>Rain (mm)</th>
                        <th style={{ border: "1px solid #ccc", padding: 6 }}>Displacement (mm)</th>
                        <th style={{ border: "1px solid #ccc", padding: 6 }}>Pressure (Pa)</th>
                        <th style={{ border: "1px solid #ccc", padding: 6 }}>Battery (%)</th>
                      </tr>
                    </thead>
                    <tbody>
                      {getSensorReadings(historySensor).map((r, i) => (
                        <tr key={i}>
                          <td style={{ border: "1px solid #ccc", padding: 6 }}>{r.lastUpdated}</td>
                          <td style={{ border: "1px solid #ccc", padding: 6 }}>{r.moisture}%</td>
                          <td style={{ border: "1px solid #ccc", padding: 6 }}>{typeof r.tilt === 'number' ? r.tilt.toFixed(2) : r.tilt}°</td>
                          <td style={{ border: "1px solid #ccc", padding: 6 }}>{r.rainfall} mm</td>
                          <td style={{ border: "1px solid #ccc", padding: 6 }}>{r.displacement} mm</td>
                          <td style={{ border: "1px solid #ccc", padding: 6 }}>{r.pressure} Pa</td>
                          <td style={{ border: "1px solid #ccc", padding: 6, color: r.battery < 20 ? "#ff4444" : "inherit", fontWeight: r.battery < 20 ? "bold" : "normal" }}>{r.battery}%</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  <div style={{ marginTop: 10, display: "flex", gap: 8, justifyContent: "space-between", alignItems: "center" }}>
                    <div style={{ fontSize: 12, color: "#666" }}>
                      Showing {getSensorReadings(historySensor).length} of {allReadings.filter(r => r.sensorId === historySensor).length} readings
                    </div>
                    <div style={{ display: "flex", gap: 8 }}>
                      <button onClick={() => setHistorySensor(null)} style={{ padding: "6px 12px", borderRadius: 6, cursor: "pointer" }}>Back</button>
                      <button onClick={() => { setHistorySensor(null); setShowHistory(false); setDateRange({ start: "", end: "" }); }} style={{ padding: "6px 12px", borderRadius: 6, cursor: "pointer" }}>Close</button>
                    </div>
                  </div>
                </>
              )}
            </div>
          )}
        </main>
      </div>
    </div>
  );
}