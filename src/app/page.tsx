import { isAuthenticated } from "@/lib/auth";
import { readState } from "@/lib/studio-store";
import { LoginScreen } from "@/components/login-screen";
import { StudioShell } from "@/components/studio-shell";

export default async function Home() {
  if (!(await isAuthenticated())) {
    return <LoginScreen />;
  }

  const state = await readState();
  return <StudioShell initialState={state} />;
}
