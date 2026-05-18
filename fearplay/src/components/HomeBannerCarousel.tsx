// =============================================================================
// FearPlay — HomeBannerCarousel
// -----------------------------------------------------------------------------
// Real translateX strip carousel — all slides rendered side-by-side in a flex
// row; the strip itself is translated so transitions are GPU-composited smooth.
// 0.6s ease-in-out on slide change, auto-advance every 3s, paused while drag.
// =============================================================================

import { useEffect, useState, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { Trophy, Users, Clock, ChevronLeft, ChevronRight, Flame } from "lucide-react";
import { bannerApi, type HomeBannerActive } from "@/lib/ownerApi";
import { mapImages } from "@/pages/Index";
import { assetUrl } from "@/lib/assetUrl";
import { supabase } from "@/lib/supabase";

function fmtCountdown(target: string | null, isLive: boolean): string {
  if (isLive) return "LIVE NOW";
  if (!target) return "";
  const diff = new Date(target).getTime() - Date.now();
  if (diff <= 0) return "LIVE NOW";
  const h = Math.floor(diff / 3_600_000);
  const m = Math.floor((diff % 3_600_000) / 60_000);
  const s = Math.floor((diff % 60_000) / 1000);
  if (h > 24) return `${Math.floor(h / 24)}d ${h % 24}h`;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

export default function HomeBannerCarousel() {
  const navigate = useNavigate();
  const [banners, setBanners] = useState<HomeBannerActive[]>([]);
  const [loading, setLoading] = useState(true);
  const [idx, setIdx] = useState(0);
  const [tick, setTick] = useState(0);
  const [dragX, setDragX] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const touchStartX = useRef<number | null>(null);
  const touchLastX = useRef<number | null>(null);
  const didDrag = useRef(false);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    bannerApi.listActive()
      .then(rows => { if (!cancelled) setBanners(rows); })
      .catch(() => { if (!cancelled) setBanners([]); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    // FIX: subscribe to BOTH home_featured_tournaments AND tournaments table changes.
    // When a tournament's status changes (e.g. completed), the banner must refresh
    // immediately so stale "JOIN NOW" buttons don't appear for ended tournaments.
    const refreshBanners = () => {
      bannerApi.listActive().then(rows => setBanners(rows)).catch(() => setBanners([]));
    };
    const channel = supabase
      .channel("home-banner-live")
      .on("postgres_changes", { event: "*", schema: "public", table: "home_featured_tournaments" }, refreshBanners)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "tournaments" }, refreshBanners)
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, []);

  // Auto-advance every 3s; paused while user is dragging
  useEffect(() => {
    if (banners.length <= 1 || isDragging) return;
    const t = setInterval(() => setIdx(i => (i + 1) % banners.length), 3000);
    return () => clearInterval(t);
  }, [banners.length, isDragging]);

  // 1Hz tick for countdown display
  useEffect(() => {
    const t = setInterval(() => setTick(x => x + 1), 1000);
    return () => clearInterval(t);
  }, []);
  void tick;

  const slideBy = (dir: 1 | -1) => {
    if (banners.length <= 1) return;
    setIdx(i => (i + dir + banners.length) % banners.length);
  };

  const onTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    touchStartX.current = e.touches[0]?.clientX ?? null;
    touchLastX.current = touchStartX.current;
    didDrag.current = false;
    setIsDragging(true);
  };

  const onTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    if (touchStartX.current == null) return;
    const x = e.touches[0]?.clientX ?? touchStartX.current;
    touchLastX.current = x;
    const delta = x - touchStartX.current;
    if (Math.abs(delta) > 6) didDrag.current = true;
    setDragX(delta);
  };

  const onTouchEnd = () => {
    const delta = (touchLastX.current ?? 0) - (touchStartX.current ?? 0);
    if (Math.abs(delta) > 50) slideBy(delta < 0 ? 1 : -1);
    touchStartX.current = null;
    touchLastX.current = null;
    setDragX(0);
    setIsDragging(false);
  };

  if (loading) {
    return (
      <div
        className="mx-3 mt-3 rounded-2xl overflow-hidden flex items-center justify-center"
        style={{
          height: "155px",
          background: "linear-gradient(135deg, hsl(255 15% 14%), hsl(255 15% 17%))",
        }}
      >
        <div className="w-6 h-6 border-2 border-purple-400 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  if (banners.length === 0) return null;

  const n = banners.length;

  // The strip width is n × containerWidth.
  // translateX(-idx/n × 100%) brings slide `idx` into view.
  // During drag, raw pixel offset is added (screen pixels = strip pixels).
  const stripTranslate = isDragging
    ? `calc(-${(idx / n) * 100}% + ${dragX}px)`
    : `-${(idx / n) * 100}%`;

  return (
    <div className="mx-3 mt-2 relative">
      <div
        className="relative rounded-2xl overflow-hidden"
        style={{
          height: "160px",
          boxShadow: "0 8px 32px rgba(0,0,0,0.5), 0 0 0 1px hsl(270 100% 65% / 0.25)",
        }}
        onTouchStart={onTouchStart}
        onTouchMove={onTouchMove}
        onTouchEnd={onTouchEnd}
      >
        {/* ── Slide strip ── */}
        <div
          className="flex h-full"
          style={{
            width: `${n * 100}%`,
            transform: `translateX(${stripTranslate})`,
            transition: isDragging ? "none" : "transform 0.6s ease-in-out",
            willChange: "transform",
          }}
        >
          {banners.map((b, i) => {
            const bgImg =
              mapImages[b.tournament_map as keyof typeof mapImages] ||
              assetUrl("/map-bermuda.png");
            // Read visual settings saved from Admin Banner Editor
            const vsRaw = (() => { try { return localStorage.getItem(`fearplay:banner:vs:${b.tournament_id}`); } catch { return null; } })();
            const vs = vsRaw ? (() => { try { return JSON.parse(vsRaw); } catch { return {}; } })() : {};
            const vsScale = Number(vs.scale ?? 1);
            const vsPosX = Number(vs.posX ?? 50);
            const vsPosY = Number(vs.posY ?? 50);
            return (
              <div
                key={b.id}
                className="relative flex-shrink-0 cursor-pointer"
                style={{ width: `${100 / n}%`, height: "160px" }}
                onClick={() => {
                  if (didDrag.current) return;
                  if (idx === i && b.tournament_id)
                    navigate(`/tournament/${b.tournament_id}`);
                }}
              >
                {/* Map background with zoom/position from Admin editor */}
                <div className="absolute inset-0 overflow-hidden">
                  <img
                    src={bgImg}
                    alt=""
                    loading={i === 0 ? "eager" : "lazy"}
                    decoding="async"
                    className="absolute inset-0 w-full h-full object-cover"
                    draggable={false}
                    style={{
                      objectPosition: `${vsPosX}% ${vsPosY}%`,
                      transform: `scale(${vsScale})`,
                      transformOrigin: `${vsPosX}% ${vsPosY}%`,
                    }}
                    onError={ev => {
                      const img = ev.target as HTMLImageElement;
                      const fallback = assetUrl("/map-bermuda.png");
                      if (!img.src.endsWith("map-bermuda.png")) img.src = fallback;
                    }}
                  />
                </div>

                {/* Tournament image on right side (if set) — shown behind text */}
                {b.banner_image_url && (
                  <div
                    className="absolute inset-0"
                    style={{
                      backgroundImage: `url(${b.banner_image_url})`,
                      backgroundSize: "cover",
                      backgroundPosition: "center",
                      clipPath: "inset(0 0 0 35%)",
                      opacity: 0.7,
                    }}
                  />
                )}

                {/* Dark overlay for text readability */}
                <div
                  className="absolute inset-0"
                  style={{
                    background:
                      "linear-gradient(to top, rgba(0,0,0,0.82) 0%, rgba(0,0,0,0.45) 45%, rgba(0,0,0,0.08) 80%, transparent 100%)",
                  }}
                />

                {/* Featured pill */}
                <div
                  className="absolute top-2.5 left-3 flex items-center gap-1 px-2 py-0.5 rounded-full text-[9px] font-display font-semibold tracking-wider"
                  style={{
                    background: "hsl(270 100% 65% / 0.25)",
                    color: "hsl(270 100% 85%)",
                    border: "1px solid hsl(270 100% 65% / 0.5)",
                    backdropFilter: "blur(8px)",
                  }}
                >
                  <Flame className="w-2.5 h-2.5" /> FEATURED
                </div>

                {/* Live / Countdown */}
                {b.show_timer && (
                  <div
                    className="absolute top-2.5 right-3 flex items-center gap-1 px-2 py-0.5 rounded-full text-[9px] font-display font-semibold"
                    style={{
                      background:
                        b.tournament_status === "live"
                          ? "hsl(0 80% 55% / 0.25)"
                          : "hsl(255 15% 14% / 0.6)",
                      color:
                        b.tournament_status === "live"
                          ? "hsl(0 80% 80%)"
                          : "hsl(0 0% 92%)",
                      border:
                        b.tournament_status === "live"
                          ? "1px solid hsl(0 80% 55% / 0.6)"
                          : "1px solid hsl(255 15% 24%)",
                      backdropFilter: "blur(8px)",
                    }}
                  >
                    <Clock className="w-2.5 h-2.5" />
                    {fmtCountdown(b.tournament_scheduled_at, b.tournament_status === "live")}
                  </div>
                )}

                {/* ── Bottom row: LEFT=map card (bigger), RIGHT=text+button ── */}
                <div
                  className="absolute bottom-0 left-0 right-0 flex items-end gap-2.5"
                  style={{ padding: "0 10px 10px 10px" }}
                >
                  {/* Map card — LEFT side, bigger */}
                  <div
                    className="flex-shrink-0 rounded-xl overflow-hidden"
                    style={{
                      width: "80px",
                      background: "rgba(10,8,20,0.72)",
                      border: "1px solid hsl(270 100% 65% / 0.45)",
                      backdropFilter: "blur(10px)",
                      boxShadow: "0 0 10px hsl(270 100% 65% / 0.25), 0 4px 16px rgba(0,0,0,0.55)",
                    }}
                  >
                    <img
                      src={bgImg}
                      alt={b.tournament_map}
                      draggable={false}
                      className="w-full object-cover"
                      style={{ height: "52px", objectPosition: `${vsPosX}% ${vsPosY}%` }}
                    />
                    <div className="px-1.5 pb-1.5 pt-1 text-center">
                      <p
                        className="font-display font-bold leading-none"
                        style={{ fontSize: "8px", color: "hsl(270 100% 85%)", letterSpacing: "0.04em" }}
                      >
                        {b.tournament_map.toUpperCase()}
                      </p>
                      <p
                        className="font-body leading-none mt-1"
                        style={{ fontSize: "7px", color: "hsl(0 0% 70%)" }}
                      >
                        {b.tournament_mode.toUpperCase()}
                      </p>
                    </div>
                  </div>

                  {/* Text content — RIGHT side */}
                  <div className="flex-1 min-w-0 flex flex-col gap-1 pb-0.5">
                    <div
                      className="font-body uppercase tracking-wider"
                      style={{ fontSize: "9px", color: "hsl(270 100% 80%)" }}
                    >
                      {b.tournament_mode} · {b.tournament_map}
                    </div>
                    <h3
                      className="font-display font-semibold leading-tight"
                      style={{ fontSize: "16px", color: "white", textShadow: "0 2px 8px rgba(0,0,0,0.7)" }}
                    >
                      {b.tournament_name}
                    </h3>

                    <div className="flex items-center gap-2 flex-wrap">
                      {b.show_prize_pool && (
                        <div className="flex items-center gap-1">
                          <Trophy className="w-3 h-3" style={{ color: "hsl(45 100% 65%)" }} />
                          <span className="font-display font-bold" style={{ fontSize: "11px", color: "white" }}>
                            C{b.tournament_prize_pool.toLocaleString("en-IN")}
                          </span>
                        </div>
                      )}
                      {b.show_entry_fee && (
                        <div className="flex items-center gap-1">
                          <span className="font-body" style={{ fontSize: "9px", color: "hsl(250 10% 75%)" }}>Entry:</span>
                          <span className="font-display font-bold" style={{ fontSize: "11px", color: "white" }}>
                            {b.tournament_entry_fee > 0 ? `C${b.tournament_entry_fee}` : "FREE"}
                          </span>
                        </div>
                      )}
                      {b.show_slots && (
                        <div className="flex items-center gap-1">
                          <Users className="w-3 h-3" style={{ color: "hsl(200 80% 70%)" }} />
                          <span className="font-display font-bold" style={{ fontSize: "11px", color: "white" }}>
                            {b.tournament_filled_slots}/{b.tournament_max_slots}
                          </span>
                        </div>
                      )}
                    </div>

                    <button
                      className="self-start px-3 py-1.5 rounded-lg font-display font-bold tracking-wider"
                      style={
                        b.tournament_status === "completed"
                          ? { fontSize: "11px", background: "hsl(250 15% 28%)", color: "hsl(0 0% 88%)", border: "1px solid hsl(250 15% 38%)" }
                          : { fontSize: "11px", background: "hsl(270 100% 72%)", color: "white", boxShadow: "0 0 16px hsl(270 100% 72% / 0.5)" }
                      }
                      onClick={e => {
                        e.stopPropagation();
                        if (b.tournament_id) navigate(`/tournament/${b.tournament_id}`);
                      }}
                    >
                      {b.tournament_status === "completed" ? "VIEW RESULT" : "JOIN NOW"}
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* ── Nav arrows + dots (absolute, above the strip) ── */}
        {banners.length > 1 && (
          <>
            <button
              className="absolute left-1 top-1/2 -translate-y-1/2 p-1.5 rounded-full z-10"
              style={{ background: "rgba(0,0,0,0.4)", backdropFilter: "blur(4px)" }}
              onClick={e => { e.stopPropagation(); slideBy(-1); }}
              aria-label="Previous"
            >
              <ChevronLeft className="w-4 h-4 text-white" />
            </button>
            <button
              className="absolute right-1 top-1/2 -translate-y-1/2 p-1.5 rounded-full z-10"
              style={{ background: "rgba(0,0,0,0.4)", backdropFilter: "blur(4px)" }}
              onClick={e => { e.stopPropagation(); slideBy(1); }}
              aria-label="Next"
            >
              <ChevronRight className="w-4 h-4 text-white" />
            </button>

            <div className="absolute bottom-1.5 left-1/2 -translate-x-1/2 flex gap-1 z-10">
              {banners.map((_, i) => (
                <button
                  key={i}
                  onClick={e => { e.stopPropagation(); setIdx(i); }}
                  style={{
                    width: i === idx ? "16px" : "5px",
                    height: "5px",
                    borderRadius: "99px",
                    background: i === idx ? "hsl(270 100% 75%)" : "rgba(255,255,255,0.4)",
                    border: "none",
                    padding: 0,
                    cursor: "pointer",
                    transition: "width 0.3s, background 0.3s",
                  }}
                />
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
