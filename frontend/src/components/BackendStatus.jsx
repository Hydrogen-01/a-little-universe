import { useState, useEffect, useCallback } from "react";
import { Server, RefreshCw } from "lucide-react";

export default function BackendStatus({ apiConfig }) {
  const [status, setStatus] = useState("checking");
  const [lastChecked, setLastChecked] = useState(null);

  const checkHealth = useCallback(async (manual = false) => {
    if (manual) {
      setStatus("checking");
    }
    const endpoint = `${apiConfig?.baseUrl || "http://localhost:8000"}${apiConfig?.healthEndpoint || "/api/v1/health"}`;

    try {
      const res = await fetch(endpoint, { method: "GET" });
      if (res.ok) {
        const data = await res.json();
        if (data.status === "healthy" || res.status === 200) {
          setStatus("online");
          setLastChecked(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
          return;
        }
      }
      setStatus("error");
    } catch {
      setStatus("offline");
    }
  }, [apiConfig]);

  useEffect(() => {
    let isMounted = true;
    const endpoint = `${apiConfig?.baseUrl || "http://localhost:8000"}${apiConfig?.healthEndpoint || "/api/v1/health"}`;

    fetch(endpoint, { method: "GET" })
      .then((res) => {
        if (!isMounted) return;
        if (res.ok) {
          setStatus("online");
          setLastChecked(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
        } else {
          setStatus("error");
        }
      })
      .catch(() => {
        if (isMounted) setStatus("offline");
      });

    const interval = setInterval(() => {
      if (isMounted) {
        checkHealth(false);
      }
    }, 30000);

    return () => {
      isMounted = false;
      clearInterval(interval);
    };
  }, [apiConfig, checkHealth]);

  return (
    <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-white/70 backdrop-blur-md border border-pink-100 shadow-sm text-xs text-gray-600 transition-all">
      <Server className="w-3.5 h-3.5 text-pink-500" />
      <span className="font-medium text-gray-500">Backend API:</span>

      {status === "checking" && (
        <span className="flex items-center gap-1.5 text-amber-600 font-medium">
          <span className="w-2 h-2 rounded-full bg-amber-400 animate-ping" />
          Connecting...
        </span>
      )}

      {status === "online" && (
        <span className="flex items-center gap-1.5 text-emerald-600 font-medium">
          <span className="w-2 h-2 rounded-full bg-emerald-500" />
          Operational {lastChecked && `(${lastChecked})`}
        </span>
      )}

      {(status === "offline" || status === "error") && (
        <span className="flex items-center gap-1.5 text-rose-500 font-medium">
          <span className="w-2 h-2 rounded-full bg-rose-400" />
          Disconnected
          <button
            type="button"
            onClick={checkHealth}
            title="Retry connecting to backend"
            className="hover:text-rose-700 ml-0.5"
          >
            <RefreshCw className="w-3 h-3 inline animate-spin-hover" />
          </button>
        </span>
      )}
    </div>
  );
}
