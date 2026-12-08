import { Navigate, Route, Routes } from "react-router-dom";
import Landing from "./pages/Landing.jsx";
import Auth from "./pages/Auth.jsx";
import Parent from "./pages/Parent.jsx";
import Privacy from "./pages/Privacy.jsx";
import Portal from "./components/Portal.jsx";
import Home from "./pages/Home.jsx";
import Profile from "./pages/Profile.jsx";
import Friends from "./pages/Friends.jsx";
import Battles from "./pages/Battles.jsx";
import Leaderboard from "./pages/Leaderboard.jsx";
import Player from "./pages/Player.jsx";
import Premium from "./pages/Premium.jsx";

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<Landing />} />
      <Route path="/auth" element={<Auth />} />
      <Route path="/parent" element={<Parent />} />
      <Route path="/privacy" element={<Privacy />} />
      {/* The player portal: signed-in students */}
      <Route element={<Portal />}>
        <Route path="/home" element={<Home />} />
        <Route path="/profile" element={<Profile />} />
        <Route path="/friends" element={<Friends />} />
        <Route path="/battles" element={<Battles />} />
        <Route path="/leaderboard" element={<Leaderboard />} />
        <Route path="/player/:username" element={<Player />} />
        <Route path="/premium" element={<Premium />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
