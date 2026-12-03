import { useCallback, useEffect, useState } from "react";
import { buildRouteHash, readRoute } from "../utils/routes.js";

export function useHashRoute() {
  const [route, setRoute] = useState(readRoute);

  useEffect(() => {
    const onHashChange = () => setRoute(readRoute());
    window.addEventListener("hashchange", onHashChange);
    return () => window.removeEventListener("hashchange", onHashChange);
  }, []);

  const navigate = useCallback((nextPage, params = {}, { replace = false } = {}) => {
    const nextHash = buildRouteHash(nextPage, params);
    if (replace) {
      if (window.location.hash !== nextHash) {
        window.history.replaceState(window.history.state, "", nextHash);
      }
      return;
    }
    if (window.location.hash === nextHash) setRoute(readRoute(nextHash));
    else window.location.hash = nextHash;
  }, []);

  const navigateToHash = useCallback((hash) => {
    if (window.location.hash === hash) setRoute(readRoute(hash));
    else window.location.hash = hash;
  }, []);

  return { page: route.page, route, navigate, navigateToHash };
}
