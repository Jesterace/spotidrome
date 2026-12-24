import { useEffect } from "react";
import { BrowserRouter, Routes, Route } from "react-router-dom";
import { useAuthStore } from "./store/authStore";
import LoginScreen from "./pages/LoginScreen";
import AppShell from "./components/AppShell";
import Home from "./pages/Home";
import Favorites from "./pages/Favorites";
import Search from "./pages/Search";
import Artists from "./pages/Artists";
import Albums from "./pages/Albums";
import AlbumView from "./pages/AlbumView";
import ArtistView from "./pages/ArtistView";
import Library from "./pages/Library";
import PlaylistView from "./pages/PlaylistView";
import Settings from "./pages/Settings";
import Downloads from "./pages/Downloads";

export default function App() {
  const isConfigured = useAuthStore((s) => s.isConfigured);
  const status = useAuthStore((s) => s.status);
  const init = useAuthStore((s) => s.init);

  // Fetch the saved password from the keyring (KWallet) once at startup.
  useEffect(() => {
    init();
  }, [init]);

  if (status === "loading") {
    return <div className="min-h-screen bg-app-bg" />;
  }

  if (!isConfigured) {
    return <LoginScreen />;
  }

  return (
    <BrowserRouter>
      <Routes>
        <Route element={<AppShell />}>
          <Route path="/" element={<Home />} />
          <Route path="/favorites" element={<Favorites />} />
          <Route path="/search" element={<Search />} />
          <Route path="/artists" element={<Artists />} />
          <Route path="/albums" element={<Albums />} />
          <Route path="/album/:id" element={<AlbumView />} />
          <Route path="/artist/:id" element={<ArtistView />} />
          <Route path="/library" element={<Library />} />
          <Route path="/playlist/:id" element={<PlaylistView />} />
          <Route path="/downloads" element={<Downloads />} />
          <Route path="/settings" element={<Settings />} />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}
