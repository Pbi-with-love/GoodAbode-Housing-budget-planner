import { useEffect, useMemo, type ReactNode } from "react";
import { useAuth } from "../auth/AuthContext";
import {
  SocialRealtimeContext,
  type SocialRealtimeClient,
} from "./SocialRealtimeContext";
import { createSocialRealtimeClient } from "./socialRealtime";

export function SocialRealtimeProvider({
  children,
  createClient = createSocialRealtimeClient,
}: {
  children: ReactNode;
  createClient?: (token: string) => SocialRealtimeClient;
}) {
  const { session } = useAuth();
  const token = session?.access_token ?? null;

  const client = useMemo(
    () => (token ? createClient(token) : null),
    [token, createClient],
  );

  useEffect(() => {
    if (!client) return;
    client.connect();
    return () => {
      client.disconnect();
    };
  }, [client]);

  return (
    <SocialRealtimeContext.Provider value={client}>
      {children}
    </SocialRealtimeContext.Provider>
  );
}

export default SocialRealtimeProvider;
