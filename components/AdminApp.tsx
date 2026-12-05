"use client";

import { useEffect, useMemo, useState } from "react";
import { EVENT_MAP } from "@/lib/events";
import { EventKey, RsvpAnswer } from "@/lib/types";
import { RSVP_DEADLINE } from "@/lib/deadline";
import { SITE_URL } from "@/lib/site";
import AdminGate from "./AdminGate";

const EVENT_KEYS: EventKey[] = [
  "kirtan",
  "bridalShower",
  "mehendi",
  "soiree",
  "djNight",
  "haldi",
  "pheras",
];

type MessageType = "kirtanUpdate" | "room" | "rsvp" | "invite" | "event" | "custom";
const MESSAGE_TYPES: { key: MessageType; label: string }[] = [
  { key: "kirtanUpdate", label: "Kirtan date & venue update" },
  { key: "room", label: "Room details" },
  { key: "rsvp", label: "RSVP reminder" },
  { key: "invite", label: "Invite" },
  { key: "event", label: "Event details" },
  { key: "custom", label: "Custom message" },
];

// {name}, {code}, {room}, {roomType} and {checkIn} are placeholders, filled in
// per-guest when a link is built.
function buildTemplate(type: MessageType, eventKey: EventKey | ""): string {
  if (type === "room") {
    let msg =
      "Hi {name}! 🏨 Your room for Neha & Jay's wedding at Ikshana Resort, Lonavala is ready.\n\n" +
      "*Room {room}*\nCheck-in: {checkIn}\n\n";
    msg += SITE_URL
      ? `You can also find this on ${SITE_URL} with your invite code {code}. `
      : "You can also find this on the wedding website with your invite code {code}. ";
    return msg + "See you soon!";
  }
  if (type === "kirtanUpdate") {
    return (
      "Hi {name}! 🙏 A quick update about the Kirtan for Neha & Jay's wedding - the date has changed. " +
      "It is now on *Friday, 4th December 2026, 6:00 PM onwards*.\n\n" +
      "A gentle heads-up on the venue: it's *ISKCON Chowpatty (South Mumbai), BV Hall, Ground Floor* - not ISKCON Juhu.\n\n" +
      "Looking forward to seeing you there!"
    );
  }
  if (type === "invite") {
    let msg = "Hi {name}! You're warmly invited to Neha & Jay's wedding celebrations 💛 Your invite code is {code} - RSVP";
    msg += SITE_URL ? ` at ${SITE_URL}` : "";
    msg += ` by ${RSVP_DEADLINE}.`;
    return msg;
  }
  if (type === "event") {
    if (!eventKey) return "";
    const ev = EVENT_MAP[eventKey];
    return `Hi {name}! Reminder for ${ev.name} - ${ev.dateFull}, ${ev.time}, at ${ev.venue}, ${ev.place}. See you there!`;
  }
  if (type === "custom") return "";
  let msg = "Hi {name}! Just a friendly reminder to RSVP for Neha & Jay's wedding - please respond by " + RSVP_DEADLINE + ". Your invite code is {code}.";
  if (SITE_URL) msg += ` RSVP here: ${SITE_URL}`;
  return msg;
}

type GuestFields = Pick<AdminRow, "name" | "code" | "room">;

const DEFAULT_CHECK_IN = "11 December, from the afternoon";

function usesRoom(template: string): boolean {
  return /\{(room|roomType|checkIn)\}/.test(template);
}

function fillTemplate(template: string, g: GuestFields): string {
  return template
    .replace(/\{name\}/g, g.name.split(" ")[0])
    .replace(/\{code\}/g, g.code)
    // drop " - {roomType}" altogether when a room has no type set
    .replace(/ - \{roomType\}/g, g.room?.type ? ` - ${g.room.type}` : "")
    .replace(/\{roomType\}/g, g.room?.type || "")
    .replace(/\{checkIn\}/g, g.room?.checkIn || DEFAULT_CHECK_IN)
    .replace(/\{room\}/g, g.room?.number || "");
}

// WhatsApp needs the full international number. Numbers saved without a country code
// (e.g. 9833222444 or 09967605067) are treated as Indian mobiles, otherwise WhatsApp
// reports them as "not on WhatsApp".
function waNumber(phone: string): string {
  let d = phone.replace(/[^\d]/g, "");
  if (d.startsWith("00")) d = d.slice(2);
  if (d.length === 11 && d.startsWith("0")) d = "91" + d.slice(1);
  if (d.length === 10 && /^[6-9]/.test(d)) d = "91" + d;
  return d;
}

// Opens the installed WhatsApp app (Mac, Windows, phone) straight into that guest's chat,
// with the message typed in and ready to send. With no number, WhatsApp opens with the
// message ready and you pick the contact yourself.
function whatsappLink(phone: string | null, template: string, g: GuestFields): string {
  const text = encodeURIComponent(fillTemplate(template, g));
  return phone ? `whatsapp://send?phone=${waNumber(phone)}&text=${text}` : `whatsapp://send?text=${text}`;
}

// Fallback for a device without the WhatsApp app: opens WhatsApp Web in the browser.
function whatsappWebLink(phone: string | null, template: string, g: GuestFields): string {
  const text = encodeURIComponent(fillTemplate(template, g));
  return phone
    ? `https://wa.me/${waNumber(phone)}?text=${text}`
    : `https://api.whatsapp.com/send?text=${text}`;
}

function emailSubject(type: MessageType, eventKey: EventKey | ""): string {
  if (type === "kirtanUpdate") return "Kirtan update - new date and venue details";
  if (type === "room") return "Your room at Ikshana Resort - Neha & Jay's wedding";
  if (type === "event" && eventKey) return `Reminder: ${EVENT_MAP[eventKey].name}`;
  return "Neha & Jay's wedding";
}

function emailLink(email: string, subject: string, template: string, g: GuestFields): string {
  // WhatsApp's *bold* markers read oddly in an email, so drop them.
  const body = fillTemplate(template, g).replace(/\*/g, "");
  return `mailto:${email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

// Every invited event answered "no" (or invited to nothing): shown greyed out at the end.
function notComing(r: AdminRow): boolean {
  return r.invited.every((k) => r.events[k] === "no");
}

function attending(r: AdminRow): boolean {
  return r.invited.some((k) => r.events[k] === "yes");
}

const EVENT_SHORT: Record<EventKey, string> = {
  kirtan: "KIR",
  bridalShower: "BS",
  mehendi: "MEH",
  soiree: "SOI",
  djNight: "DJ",
  haldi: "HAL",
  pheras: "PHE",
};

interface AdminRow {
  id: number;
  name: string;
  city: string | null;
  code: string;
  group: string | null;
  phone: string | null;
  email: string | null;
  invited: EventKey[];
  events: Partial<Record<EventKey, RsvpAnswer>>;
  answered: number;
  totalInvited: number;
  room: { number: string; type: string; checkIn: string } | null;
  djOn: boolean;
  meal: string | null;
  arrival: string | null;
  departure: string | null;
  transport: string | null;
  message: string | null;
  submittedAt: string | null;
}

function SettingToggle({
  on,
  onToggle,
  label,
  description,
}: {
  on: boolean;
  onToggle: () => void;
  label: string;
  description: string;
}) {
  return (
    <div className="mb-4 flex items-center gap-4 px-4 py-3.5 bg-parchment border border-border rounded-sm">
      <button
        onClick={onToggle}
        role="switch"
        aria-checked={on}
        className="relative shrink-0 w-11 h-6 rounded-full border cursor-pointer transition-colors"
        style={{
          background: on ? "#7A0C22" : "transparent",
          borderColor: on ? "#7A0C22" : "#C9AE80",
        }}
      >
        <span
          className="absolute top-0.5 w-5 h-5 rounded-full bg-cream transition-all"
          style={{ left: on ? "22px" : "2px" }}
        />
      </button>
      <div>
        <div className="text-[15.5px] text-inkSoft font-medium">{label}</div>
        <div className="text-[14px] text-inkMuted">{description}</div>
      </div>
    </div>
  );
}

function Collapsible({
  title,
  subtitle,
  defaultOpen,
  children,
}: {
  title: string;
  subtitle?: string;
  defaultOpen?: boolean;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(Boolean(defaultOpen));
  return (
    <div className="mb-4 bg-creamCard border border-border rounded-sm">
      <button
        onClick={() => setOpen((o) => !o)}
        className="w-full flex items-center justify-between gap-3 p-4 bg-transparent border-none cursor-pointer text-left"
      >
        <div>
          <div className="text-[15.5px] text-inkSoft font-medium">{title}</div>
          {subtitle && <div className="text-[13px] text-inkMuted mt-0.5">{subtitle}</div>}
        </div>
        <span className="text-sm tracking-[.14em] uppercase text-maroon shrink-0">
          {open ? "Hide" : "Show"}
        </span>
      </button>
      {open && <div className="px-4 pb-4">{children}</div>}
    </div>
  );
}

interface EventStat {
  invited: number;
  confirmed: number;
}

interface Stats {
  guests: number;
  events: Record<EventKey, EventStat>;
  roomsHeld: number;
  guestsInRooms?: number;
  roomsTotal?: number | null;
}

export default function AdminApp() {
  const [rows, setRows] = useState<AdminRow[]>([]);
  const [stats, setStats] = useState<Stats | null>(null);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("all");
  const [copied, setCopied] = useState(false);
  const [editingRoom, setEditingRoom] = useState<number | null>(null);
  const [roomDraft, setRoomDraft] = useState({ number: "", roomType: "", checkIn: "" });
  const [roomsRevealed, setRoomsRevealed] = useState(false);
  const [scheduleRevealed, setScheduleRevealed] = useState(false);
  const [settingsLoaded, setSettingsLoaded] = useState(false);
  const [expanded, setExpanded] = useState<number | null>(null);
  const [addDraft, setAddDraft] = useState({
    name: "",
    city: "",
    group: "",
    phone: "",
    email: "",
    relation: "",
    invited: {} as Partial<Record<EventKey, boolean>>,
  });
  const [addSaving, setAddSaving] = useState(false);
  const [addError, setAddError] = useState("");
  const [removingId, setRemovingId] = useState<number | null>(null);
  const [manageEvent, setManageEvent] = useState<EventKey | "">("");
  const [addToEventSearch, setAddToEventSearch] = useState("");
  const [invitingId, setInvitingId] = useState<number | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const [showReminders, setShowReminders] = useState(false);
  const [messageType, setMessageType] = useState<MessageType>("kirtanUpdate");
  const [messageEvent, setMessageEvent] = useState<EventKey | "">("");
  const [messageDraft, setMessageDraft] = useState(buildTemplate("kirtanUpdate", ""));
  // Which message the ticks belong to. Ready-made messages keep their ticks even if the
  // wording is edited; a custom message is identified by its text.
  const messageKey = useMemo(() => {
    if (messageType === "event") return `event:${messageEvent || "none"}`;
    if (messageType !== "custom") return messageType;
    let h = 0;
    for (let i = 0; i < messageDraft.length; i++) h = (h * 31 + messageDraft.charCodeAt(i)) | 0;
    return `custom:${(h >>> 0).toString(36)}`;
  }, [messageType, messageEvent, messageDraft]);
  const [selectEvent, setSelectEvent] = useState<EventKey | "">("");
  const [sentIds, setSentIds] = useState<Set<number>>(new Set());
  const [skippedIds, setSkippedIds] = useState<Set<number>>(new Set());
  const [sentAt, setSentAt] = useState<Record<number, string>>({});
  // per-guest "send to a different number" (this session only, unless saved)
  const [altPhones, setAltPhones] = useState<Record<number, string>>({});
  const [altEditing, setAltEditing] = useState<number | null>(null);
  const [altDraft, setAltDraft] = useState("");
  const [altSaving, setAltSaving] = useState(false);
  const [lastOpenedId, setLastOpenedId] = useState<number | null>(null);

  function changeMessageType(type: MessageType) {
    setMessageType(type);
    setMessageDraft(buildTemplate(type, type === "event" ? messageEvent : ""));
  }

  function changeMessageEvent(eventKey: EventKey | "") {
    setMessageEvent(eventKey);
    setMessageDraft(buildTemplate("event", eventKey));
  }

  // Reopen on the message you were last working on: this browser's last choice, otherwise
  // the message most recently sent from any device.
  const [sendSummary, setSendSummary] = useState<Record<string, number>>({});
  const [messageRestored, setMessageRestored] = useState(false);
  useEffect(() => {
    let saved: { type?: MessageType; event?: EventKey | ""; draft?: string } | null = null;
    try {
      saved = JSON.parse(window.localStorage.getItem("nj-admin-message") || "null");
    } catch {
      saved = null;
    }
    fetch("/api/admin/sends?summary=1")
      .then((res) => (res.ok ? res.json() : {}))
      .then((data: { summary?: Record<string, number>; lastKey?: string | null }) => {
        setSendSummary(data.summary || {});
        let type: MessageType | undefined = saved?.type;
        let event: EventKey | "" = saved?.event || "";
        if (!type && data.lastKey) {
          if (data.lastKey.startsWith("event:")) {
            type = "event";
            event = data.lastKey.slice(6) as EventKey;
          } else if (!data.lastKey.startsWith("custom:")) {
            type = data.lastKey as MessageType;
          }
        }
        if (type && MESSAGE_TYPES.some((t) => t.key === type)) {
          setMessageType(type);
          setMessageEvent(event);
          setMessageDraft(type === "custom" ? saved?.draft || "" : buildTemplate(type, event));
        }
      })
      .catch(() => {})
      .finally(() => setMessageRestored(true));
  }, []);
  useEffect(() => {
    if (!messageRestored) return;
    try {
      window.localStorage.setItem(
        "nj-admin-message",
        JSON.stringify({ type: messageType, event: messageEvent, draft: messageType === "custom" ? messageDraft : undefined })
      );
    } catch {
      // private browsing etc. - nothing to remember
    }
  }, [messageRestored, messageType, messageEvent, messageDraft]);

  async function loadGuests() {
    const res = await fetch("/api/admin/guests");
    if (!res.ok) return;
    const data = await res.json();
    setRows(data.rows || []);
    setStats(data.stats || null);
    loadSettings();
  }

  async function loadSettings() {
    const res = await fetch("/api/admin/settings");
    if (res.ok) {
      const data = await res.json();
      setRoomsRevealed(Boolean(data.roomsRevealed));
      setScheduleRevealed(Boolean(data.scheduleRevealed));
    }
    setSettingsLoaded(true);
  }

  async function toggleRoomsRevealed() {
    const next = !roomsRevealed;
    setRoomsRevealed(next);
    await fetch("/api/admin/settings", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ roomsRevealed: next }),
    });
  }

  async function toggleScheduleRevealed() {
    const next = !scheduleRevealed;
    setScheduleRevealed(next);
    await fetch("/api/admin/settings", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ scheduleRevealed: next }),
    });
  }

  // Load the saved ticks for the message currently chosen.
  useEffect(() => {
    let cancelled = false;
    fetch(`/api/admin/sends?key=${encodeURIComponent(messageKey)}`)
      .then((res) => (res.ok ? res.json() : { sends: [] }))
      .then((data: { sends?: { guestId: number; status: string; at: string }[] }) => {
        if (cancelled) return;
        const sends = data.sends || [];
        setSentIds(new Set(sends.filter((x) => x.status === "sent").map((x) => x.guestId)));
        setSkippedIds(new Set(sends.filter((x) => x.status === "skipped").map((x) => x.guestId)));
        setSentAt(Object.fromEntries(sends.map((x) => [x.guestId, x.at])));
        setLastOpenedId(null);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [messageKey]);

  useEffect(() => {
    loadGuests();
  }, []);

  async function addGuest() {
    if (!addDraft.name.trim()) {
      setAddError("Name is required.");
      return;
    }
    const confirmed = window.confirm(
      `Add ${addDraft.name.trim()} as a new guest?\n\nAn invite code will be generated for them.`
    );
    if (!confirmed) return;
    setAddSaving(true);
    setAddError("");
    const res = await fetch("/api/admin/guests", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: addDraft.name.trim(),
        city: addDraft.city.trim(),
        group: addDraft.group.trim(),
        phone: addDraft.phone.trim(),
        email: addDraft.email.trim(),
        relation: addDraft.relation.trim(),
        invited: addDraft.invited,
      }),
    });
    setAddSaving(false);
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      setAddError(data.error || "Could not add guest.");
      return;
    }
    setAddDraft({ name: "", city: "", group: "", phone: "", email: "", relation: "", invited: {} });
    loadGuests();
  }

  async function removeGuest(row: AdminRow) {
    const confirmed = window.confirm(
      `Remove ${row.name}?\n\nThis permanently deletes them and all their RSVP answers, meal preference, and messages. This cannot be undone.`
    );
    if (!confirmed) return;
    setRemovingId(row.id);
    const res = await fetch(`/api/admin/guests/${row.id}`, { method: "DELETE" });
    setRemovingId(null);
    if (res.ok) {
      setRows((rs) => rs.filter((r) => r.id !== row.id));
    } else {
      window.alert("Could not remove guest.");
    }
  }

  async function setEventInvite(row: AdminRow, eventKey: EventKey, on: boolean) {
    const confirmed = window.confirm(
      on
        ? `Add ${row.name} to the ${EVENT_MAP[eventKey].name} guest list?`
        : `Remove ${row.name} from ${EVENT_MAP[eventKey].name}?\n\nThis also clears any RSVP answer they gave for it.`
    );
    if (!confirmed) return;
    setInvitingId(row.id);
    const res = await fetch(`/api/admin/guests/${row.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ type: "invite", eventKey, on }),
    });
    setInvitingId(null);
    if (!res.ok) {
      window.alert("Could not update the invite list.");
      return;
    }
    setRows((rs) =>
      rs.map((r) => {
        if (r.id !== row.id) return r;
        const invited = on
          ? [...r.invited, eventKey]
          : r.invited.filter((k) => k !== eventKey);
        const events = { ...r.events };
        if (!on) delete events[eventKey];
        return {
          ...r,
          invited,
          events,
          totalInvited: invited.length,
          answered: Object.keys(events).length,
          djOn: eventKey === "djNight" ? on : r.djOn,
        };
      })
    );
  }

  async function toggleDj(row: AdminRow) {
    const nextOn = !row.djOn;
    setRows((rs) => rs.map((r) => (r.id === row.id ? { ...r, djOn: nextOn } : r)));
    await fetch(`/api/admin/guests/${row.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ type: "dj", on: nextOn }),
    });
  }

  async function cycleEventAnswer(row: AdminRow, key: EventKey) {
    const current = row.events[key] ?? null;
    const next: RsvpAnswer | null = current === null ? "yes" : current === "yes" ? "no" : null;
    const nextLabel = next === "yes" ? "Yes" : next === "no" ? "No" : "Pending (clear the answer)";
    const confirmed = window.confirm(
      `Set ${row.name}’s RSVP for ${EVENT_MAP[key].name} to "${nextLabel}"?\n\nThis records the RSVP on the guest’s behalf.`
    );
    if (!confirmed) return;
    setRows((rs) =>
      rs.map((r) =>
        r.id === row.id
          ? {
              ...r,
              events: next === null ? { ...r.events, [key]: undefined } : { ...r.events, [key]: next },
              answered: Object.values({ ...r.events, [key]: next }).filter(Boolean).length,
            }
          : r
      )
    );
    await fetch(`/api/admin/guests/${row.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ type: "event", eventKey: key, answer: next }),
    });
  }

  function startEditRoom(row: AdminRow) {
    setEditingRoom(row.id);
    setRoomDraft({ number: row.room?.number || "", roomType: row.room?.type || "", checkIn: row.room?.checkIn || "" });
  }

  async function saveRoom(id: number) {
    const res = await fetch(`/api/admin/guests/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ type: "room", ...roomDraft }),
    });
    if (res.ok) {
      setRows((rs) =>
        rs.map((r) =>
          r.id === id
            ? {
                ...r,
                room: roomDraft.number
                  ? { number: roomDraft.number, type: roomDraft.roomType, checkIn: roomDraft.checkIn }
                  : null,
              }
            : r
        )
      );
    }
    setEditingRoom(null);
  }

  const shown = useMemo(() => {
    let list = rows.slice();
    const q = search.trim().toLowerCase();
    if (q) {
      list = list.filter(
        (r) =>
          r.name.toLowerCase().includes(q) ||
          (r.group || "").toLowerCase().includes(q) ||
          (r.city || "").toLowerCase().includes(q) ||
          r.code.toLowerCase().includes(q)
      );
    }
    if (filter === "answered") list = list.filter((r) => r.answered > 0);
    if (filter === "waiting") list = list.filter((r) => r.answered === 0);
    if (filter === "room") list = list.filter((r) => r.room?.number);
    if (filter === "dj") list = list.filter((r) => r.djOn);
    if (filter === "attending") list = list.filter(attending);
    if (filter === "notComing") list = list.filter(notComing);
    // guests who aren't coming to anything go to the end
    return [...list.filter((r) => !notComing(r)), ...list.filter(notComing)];
  }, [rows, search, filter]);

  function copyCodes() {
    const text = rows.map((r) => `${r.name}\t${r.code}`).join("\n");
    navigator.clipboard
      .writeText(text)
      .then(() => {
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      })
      .catch(() => {});
  }

  function toggleSelected(id: number) {
    setSelectNote("");
    setSelectedIds((s) => {
      const next = new Set(s);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  // Who the chosen message is meant for.
  function inAudience(r: AdminRow): boolean {
    if (messageType === "room") return Boolean(r.room?.number);
    if (messageType === "kirtanUpdate") return r.invited.includes("kirtan") && r.events.kirtan !== "no";
    if (messageType === "event" && messageEvent) {
      return r.invited.includes(messageEvent) && r.events[messageEvent] !== "no";
    }
    if (messageType === "rsvp") return r.invited.some((k) => !r.events[k]);
    return !notComing(r);
  }

  const [selectNote, setSelectNote] = useState("");

  function selectNotSent() {
    const ids = rows.filter((r) => inAudience(r) && !sentIds.has(r.id) && !skippedIds.has(r.id)).map((r) => r.id);
    setSelectedIds(new Set(ids));
    setSelectEvent("");
    setShowReminders(ids.length > 0);
    setSelectNote(ids.length ? "" : "Everyone this message is for has already been sent it ✓");
  }

  function selectWithRoom() {
    setSelectNote("");
    setSelectEvent("");
    // everyone with a room - guests with no number on file can still be sent via "Pick contact"
    setSelectedIds(new Set(rows.filter((r) => r.room?.number).map((r) => r.id)));
    setShowReminders(true);
  }

  function selectInvitedTo(eventKey: EventKey | "") {
    setSelectNote("");
    setSelectEvent(eventKey);
    if (!eventKey) return;
    setSelectedIds(
      new Set(
        rows
          .filter((r) => r.invited.includes(eventKey) && r.events[eventKey] !== "no")
          .map((r) => r.id)
      )
    );
    setShowReminders(true);
  }

  // Ticks are saved per message, so they're still there when the list is opened again.
  const [saveError, setSaveError] = useState("");

  // keepalive lets the request finish even while the browser hands over to WhatsApp / Mail.
  function saveSend(guestId: number, status: "sent" | "skipped" | null, sentTo?: string, attempt = 0) {
    fetch("/api/admin/sends", {
      method: status ? "POST" : "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(status ? { key: messageKey, guestId, status, sentTo } : { key: messageKey, guestId }),
      keepalive: true,
    })
      .then((res) => {
        if (!res.ok) throw new Error(String(res.status));
        setSaveError("");
      })
      .catch(() => {
        if (attempt < 2) setTimeout(() => saveSend(guestId, status, sentTo, attempt + 1), 1500);
        else setSaveError("A tick couldn't be saved - check your connection; it will show again after a refresh if it didn't save.");
      });
  }

  // Tick first, then open WhatsApp / Mail. Opening the app from a normal link can make the
  // browser start leaving the page, which dropped ticks and left the page half-redrawn.
  function openAndTick(e: React.MouseEvent<HTMLAnchorElement>, id: number, sentTo?: string) {
    const url = e.currentTarget.getAttribute("href") || "";
    e.preventDefault();
    if (url.startsWith("http")) {
      window.open(url, "_blank", "noopener"); // new tabs must open straight away or get blocked
      markOpened(id, sentTo);
      return;
    }
    markOpened(id, sentTo);
    window.setTimeout(() => {
      window.location.href = url;
    }, 60);
  }

  function markOpened(id: number, sentTo?: string) {
    if (!sentIds.has(id)) setSendSummary((m) => ({ ...m, [messageKey]: (m[messageKey] || 0) + 1 }));
    setSentIds((s) => new Set(s).add(id));
    setSentAt((m) => ({ ...m, [id]: new Date().toISOString() }));
    setLastOpenedId(id);
    saveSend(id, "sent", sentTo);
  }

  // Undo a ✓ when a message didn't actually go (e.g. WhatsApp said "not on WhatsApp");
  // the guest goes back into the "Open next guest" queue.
  function unmarkOpened(id: number) {
    if (sentIds.has(id)) setSendSummary((m) => ({ ...m, [messageKey]: Math.max(0, (m[messageKey] || 0) - 1) }));
    setSentIds((s) => {
      const next = new Set(s);
      next.delete(id);
      return next;
    });
    setSkippedIds((s) => {
      const next = new Set(s);
      next.delete(id);
      return next;
    });
    saveSend(id, null);
  }

  function skipGuest(id: number) {
    setSkippedIds((s) => new Set(s).add(id));
    saveSend(id, "skipped");
  }

  function sendNumber(r: AdminRow): string | null {
    return altPhones[r.id] || r.phone || null;
  }

  function startAlt(r: AdminRow) {
    setAltEditing(r.id);
    setAltDraft(altPhones[r.id] || "");
  }

  function useAlt(id: number) {
    const v = altDraft.trim();
    setAltPhones((m) => {
      const next = { ...m };
      if (v) next[id] = v;
      else delete next[id];
      return next;
    });
    setAltEditing(null);
  }

  async function saveAltAsPhone(id: number) {
    const v = altDraft.trim();
    if (!v) return;
    setAltSaving(true);
    const res = await fetch(`/api/admin/guests/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ type: "phone", phone: v }),
    });
    setAltSaving(false);
    if (res.ok) {
      setRows((rs) => rs.map((r) => (r.id === id ? { ...r, phone: v } : r)));
      setAltPhones((m) => {
        const next = { ...m };
        delete next[id];
        return next;
      });
      setAltEditing(null);
    }
  }

  function restartQueue() {
    if (!window.confirm("Clear every tick for this message? Use this only to send it to everyone again.")) return;
    setSentIds(new Set());
    setSkippedIds(new Set());
    setSentAt({});
    setSendSummary((m) => ({ ...m, [messageKey]: 0 }));
    fetch("/api/admin/sends", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ key: messageKey }),
    }).catch(() => {});
  }

  function clearSelection() {
    setSelectNote("");
    setSelectEvent("");
    setSelectedIds(new Set());
    setShowReminders(false);
  }

  const selectedGuests = rows.filter((r) => selectedIds.has(r.id));
  const needsRoom = usesRoom(messageDraft);
  // "Open next guest": everyone selected who can actually be sent this message
  // Guests with no number or email are still in the queue: for them WhatsApp opens with the
  // message typed in and you pick the contact.
  const queue = selectedGuests.filter((r) => !(needsRoom && !r.room?.number));
  const queueDone = queue.filter((r) => sentIds.has(r.id) || skippedIds.has(r.id)).length;
  const nextGuest = queue.find((r) => !sentIds.has(r.id) && !skippedIds.has(r.id)) || null;
  const nextLink = nextGuest
    ? sendNumber(nextGuest)
      ? whatsappLink(sendNumber(nextGuest), messageDraft, nextGuest)
      : nextGuest.email
        ? emailLink(nextGuest.email, emailSubject(messageType, messageEvent), messageDraft, nextGuest)
        : whatsappLink(null, messageDraft, nextGuest)
    : "";

  return (
    <AdminGate active="guests">
      {stats && (
        <div>
          {settingsLoaded && (
            <div className="mb-6">
              <SettingToggle
                on={roomsRevealed}
                onToggle={toggleRoomsRevealed}
                label="Reveal room details to guests"
                description={
                  roomsRevealed
                    ? "Guests with a room assigned now see their room number and type."
                    : "Guests see a “we'll share room details soon” placeholder instead of their room number."
                }
              />
              <SettingToggle
                on={scheduleRevealed}
                onToggle={toggleScheduleRevealed}
                label="Reveal schedule to guests"
                description={
                  scheduleRevealed
                    ? "Guests see their confirmed events under “Your schedule.”"
                    : "The “Your schedule” heading stays visible, but guests see “Will be shared once things are finalized” instead of their events."
                }
              />
            </div>
          )}

          <div
            className="grid gap-3.5 mb-6"
            style={{ gridTemplateColumns: "repeat(auto-fit,minmax(130px,1fr))" }}
          >
            <div className="bg-creamCard border border-border rounded-sm px-4 py-4">
              <div className="font-display text-2xl text-maroon leading-none">{stats.guests}</div>
              <div className="text-sm tracking-[.14em] uppercase text-inkMuted mt-1.5">Guests</div>
            </div>
            {EVENT_KEYS.map((key) => {
              const s = stats.events[key];
              return (
                <div key={key} className="bg-creamCard border border-border rounded-sm px-4 py-4">
                  <div className="font-display text-2xl text-maroon leading-none">
                    {s.confirmed}
                    <span className="text-base text-inkMuted"> / {s.invited}</span>
                  </div>
                  <div className="text-sm tracking-[.14em] uppercase text-inkMuted mt-1.5">
                    {EVENT_MAP[key].name}
                  </div>
                </div>
              );
            })}
            <div className="bg-creamCard border border-border rounded-sm px-4 py-4">
              <div className="font-display text-2xl text-maroon leading-none">
                {stats.roomsHeld}
                {stats.roomsTotal ? <span className="text-base text-inkMuted"> / {stats.roomsTotal}</span> : null}
              </div>
              <div className="text-sm tracking-[.14em] uppercase text-inkMuted mt-1.5">Rooms assigned</div>
              <div className="text-[13px] text-inkMuted mt-1">
                {stats.roomsTotal ? `${stats.roomsTotal - stats.roomsHeld} available · ` : ""}
                {stats.guestsInRooms ?? 0} guests staying
              </div>
            </div>
          </div>

          <Collapsible title="Add &amp; manage invites" subtitle="Add a new guest, or add/remove guests from one event's list.">
            <div className="mb-5">
              <div className="text-[15.5px] text-inkSoft font-medium mb-3">Add a new guest</div>
              <div className="grid gap-3 mb-3" style={{ gridTemplateColumns: "repeat(auto-fit,minmax(180px,1fr))" }}>
                <input
                  value={addDraft.name}
                  onChange={(e) => setAddDraft((d) => ({ ...d, name: e.target.value }))}
                  placeholder="Name *"
                  className="p-2.5 border border-borderInput rounded-[2px] bg-white text-ink text-[14.5px]"
                />
                <input
                  value={addDraft.city}
                  onChange={(e) => setAddDraft((d) => ({ ...d, city: e.target.value }))}
                  placeholder="City"
                  className="p-2.5 border border-borderInput rounded-[2px] bg-white text-ink text-[14.5px]"
                />
                <input
                  value={addDraft.group}
                  onChange={(e) => setAddDraft((d) => ({ ...d, group: e.target.value }))}
                  placeholder="Group"
                  className="p-2.5 border border-borderInput rounded-[2px] bg-white text-ink text-[14.5px]"
                />
                <input
                  value={addDraft.relation}
                  onChange={(e) => setAddDraft((d) => ({ ...d, relation: e.target.value }))}
                  placeholder="Relation"
                  className="p-2.5 border border-borderInput rounded-[2px] bg-white text-ink text-[14.5px]"
                />
                <input
                  value={addDraft.phone}
                  onChange={(e) => setAddDraft((d) => ({ ...d, phone: e.target.value }))}
                  placeholder="Phone"
                  className="p-2.5 border border-borderInput rounded-[2px] bg-white text-ink text-[14.5px]"
                />
                <input
                  value={addDraft.email}
                  onChange={(e) => setAddDraft((d) => ({ ...d, email: e.target.value }))}
                  placeholder="Email"
                  className="p-2.5 border border-borderInput rounded-[2px] bg-white text-ink text-[14.5px]"
                />
              </div>
              <div className="mb-3">
                <div className="text-sm tracking-[.14em] uppercase text-inkMuted mb-1.5">Invite to</div>
                <div className="flex flex-wrap gap-3">
                  {EVENT_KEYS.map((key) => (
                    <label
                      key={key}
                      className="flex items-center gap-1.5 text-[14.5px] text-inkSoft cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        checked={Boolean(addDraft.invited[key])}
                        onChange={(e) =>
                          setAddDraft((d) => ({
                            ...d,
                            invited: { ...d.invited, [key]: e.target.checked },
                          }))
                        }
                      />
                      {EVENT_MAP[key].name}
                    </label>
                  ))}
                </div>
              </div>
              {addError && <div className="mb-3 text-[14.5px] text-maroonHover">{addError}</div>}
              <button
                onClick={addGuest}
                disabled={addSaving}
                className="px-[18px] py-[11px] bg-maroon text-cream border-none rounded-[2px] text-sm tracking-[.16em] uppercase cursor-pointer disabled:opacity-60"
              >
                {addSaving ? "Adding…" : "Add guest"}
              </button>
            </div>

            <div className="pt-4 border-t border-border">
              <div className="text-[15.5px] text-inkSoft font-medium mb-1">
                Manage event guest lists
              </div>
              <div className="text-[14px] text-inkMuted mb-3">
                See who&apos;s invited to an event, and add or remove guests from it.
              </div>
              <select
                value={manageEvent}
                onChange={(e) => {
                  setManageEvent(e.target.value as EventKey | "");
                  setAddToEventSearch("");
                }}
                className="p-[11px] border border-borderInput rounded-[2px] bg-white text-ink"
              >
                <option value="">Choose an event…</option>
                {EVENT_KEYS.map((key) => (
                  <option key={key} value={key}>
                    {EVENT_MAP[key].name}
                  </option>
                ))}
              </select>

              {manageEvent &&
                (() => {
                  const invitedList = rows
                    .filter((r) => r.invited.includes(manageEvent))
                    .sort((a, b) => a.name.localeCompare(b.name));
                  const q = addToEventSearch.trim().toLowerCase();
                  const candidates = q
                    ? rows
                        .filter((r) => !r.invited.includes(manageEvent) && r.name.toLowerCase().includes(q))
                        .slice(0, 30)
                    : [];
                  return (
                    <div className="grid gap-5 mt-4" style={{ gridTemplateColumns: "repeat(auto-fit,minmax(280px,1fr))" }}>
                      <div>
                        <div className="text-sm tracking-[.14em] uppercase text-inkMuted mb-2">
                          Invited ({invitedList.length})
                        </div>
                        <div className="max-h-[320px] overflow-y-auto flex flex-col gap-1.5 pr-1">
                          {invitedList.length === 0 && (
                            <div className="text-[14.5px] text-inkMuted">No one invited yet.</div>
                          )}
                          {invitedList.map((r) => (
                            <div
                              key={r.id}
                              className="flex items-center justify-between gap-2 px-2.5 py-1.5 bg-parchment rounded-sm text-[14.5px] text-inkSoft"
                            >
                              <span>{r.name}</span>
                              <button
                                onClick={() => setEventInvite(r, manageEvent, false)}
                                disabled={invitingId === r.id}
                                className="shrink-0 px-2 py-1 bg-transparent border border-maroonHover rounded-[2px] text-maroonHover text-[12px] tracking-[.1em] uppercase cursor-pointer disabled:opacity-60"
                              >
                                Remove
                              </button>
                            </div>
                          ))}
                        </div>
                      </div>
                      <div>
                        <div className="text-sm tracking-[.14em] uppercase text-inkMuted mb-2">
                          Add a guest
                        </div>
                        <input
                          value={addToEventSearch}
                          onChange={(e) => setAddToEventSearch(e.target.value)}
                          placeholder="Search by name"
                          className="w-full p-2.5 mb-2 border border-borderInput rounded-[2px] bg-white text-ink text-[14.5px]"
                        />
                        <div className="max-h-[280px] overflow-y-auto flex flex-col gap-1.5 pr-1">
                          {!q && (
                            <div className="text-[14.5px] text-inkMuted">
                              Type a name to find a guest to add.
                            </div>
                          )}
                          {q && candidates.length === 0 && (
                            <div className="text-[14.5px] text-inkMuted">No matching guests.</div>
                          )}
                          {candidates.map((r) => (
                            <div
                              key={r.id}
                              className="flex items-center justify-between gap-2 px-2.5 py-1.5 border border-border rounded-sm text-[14.5px] text-inkSoft"
                            >
                              <span>{r.name}</span>
                              <button
                                onClick={() => setEventInvite(r, manageEvent, true)}
                                disabled={invitingId === r.id}
                                className="shrink-0 px-2 py-1 bg-maroon text-cream border-none rounded-[2px] text-[12px] tracking-[.1em] uppercase cursor-pointer disabled:opacity-60"
                              >
                                Add
                              </button>
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                  );
                })()}
            </div>
          </Collapsible>

          <Collapsible title="Send reminders" subtitle="Compose a WhatsApp message, pick guests, and send." defaultOpen>
            <div className="mb-4">
              <div className="text-[15.5px] text-inkSoft font-medium mb-1">Reminder message</div>
              <div className="text-[14px] text-inkMuted mb-3">
                Choose a starting point, then edit freely. This is what every WhatsApp{" "}
                <strong className="text-maroon font-medium">Remind</strong> link below sends -
                per guest, per event, or in bulk. Use <code>{"{name}"}</code>, <code>{"{code}"}</code>,{" "}
                <code>{"{room}"}</code>, <code>{"{roomType}"}</code> and <code>{"{checkIn}"}</code>{" "}
                to insert a guest&apos;s first name, invite code and room details.
              </div>
              <div className="flex flex-wrap gap-3 mb-3">
                <select
                  value={messageType}
                  onChange={(e) => changeMessageType(e.target.value as MessageType)}
                  className="p-[11px] border border-borderInput rounded-[2px] bg-white text-ink"
                >
                  {MESSAGE_TYPES.map((t) => (
                    <option key={t.key} value={t.key}>
                      {t.label}
                      {t.key !== "event" && t.key !== "custom" && sendSummary[t.key] ? ` (${sendSummary[t.key]} sent)` : ""}
                    </option>
                  ))}
                </select>
                {messageType === "event" && (
                  <select
                    value={messageEvent}
                    onChange={(e) => changeMessageEvent(e.target.value as EventKey | "")}
                    className="p-[11px] border border-borderInput rounded-[2px] bg-white text-ink"
                  >
                    <option value="">Choose an event…</option>
                    {EVENT_KEYS.map((key) => (
                      <option key={key} value={key}>
                        {EVENT_MAP[key].name}
                        {sendSummary[`event:${key}`] ? ` (${sendSummary[`event:${key}`]} sent)` : ""}
                      </option>
                    ))}
                  </select>
                )}
              </div>
              <textarea
                value={messageDraft}
                onChange={(e) => setMessageDraft(e.target.value)}
                rows={6}
                placeholder={messageType === "custom" ? "Write your message… use {name} and {code} as placeholders." : ""}
                className="w-full p-2.5 border border-borderInput rounded-[2px] bg-white text-ink text-[14.5px]"
              />
            </div>

            <div className="mb-4 flex flex-wrap items-center gap-3 px-4 py-3.5 bg-parchment border border-border rounded-sm">
              <div className="text-[15.5px] text-inkSoft font-medium">
                {selectedIds.size > 0 ? `${selectedIds.size} guest${selectedIds.size === 1 ? "" : "s"} selected` : "Select guests below to send reminders"}
              </div>
              <button
                onClick={selectNotSent}
                className="px-3.5 py-2 bg-transparent border border-maroon rounded-[2px] text-maroon text-[13px] tracking-[.1em] uppercase cursor-pointer"
              >
                Select everyone not sent yet
              </button>
              <button
                onClick={selectWithRoom}
                className="px-3.5 py-2 bg-transparent border border-maroon rounded-[2px] text-maroon text-[13px] tracking-[.1em] uppercase cursor-pointer"
              >
                Select everyone with a room
              </button>
              <select
                value={selectEvent}
                onChange={(e) => selectInvitedTo(e.target.value as EventKey | "")}
                className="px-2.5 py-2 border border-maroon rounded-[2px] bg-transparent text-maroon text-[13px] tracking-[.1em] uppercase cursor-pointer"
              >
                <option value="">Select everyone invited to…</option>
                {EVENT_KEYS.map((key) => (
                  <option key={key} value={key}>
                    {EVENT_MAP[key].name}
                  </option>
                ))}
              </select>
              {selectedIds.size > 0 && (
                <>
                  <button
                    onClick={() => setShowReminders((s) => !s)}
                    className="px-3.5 py-2 bg-maroon text-cream border-none rounded-[2px] text-[13px] tracking-[.1em] uppercase cursor-pointer"
                  >
                    {showReminders ? "Hide reminders" : `Send reminders (${selectedIds.size})`}
                  </button>
                  <button
                    onClick={clearSelection}
                    className="px-3.5 py-2 bg-transparent border border-borderInput rounded-[2px] text-inkSoft text-[13px] tracking-[.1em] uppercase cursor-pointer"
                  >
                    Clear selection
                  </button>
                </>
              )}
            </div>

            {selectNote && (
              <div className="mb-4 px-4 py-3 bg-creamCard border border-[#2E7D5B]/40 rounded-sm text-[14.5px] text-[#2E7D5B]">
                {selectNote}
              </div>
            )}
            {saveError && (
              <div className="mb-4 px-4 py-3 bg-errorBg border-l-2 border-maroon text-[14.5px] text-errorText">{saveError}</div>
            )}
            {showReminders && selectedGuests.length > 0 && (
              <div className="bg-parchment border border-border rounded-sm p-4">
                <div className="text-[15.5px] text-inkSoft font-medium mb-1">Send WhatsApp messages</div>
                <div className="text-[14px] text-inkMuted mb-4">
                  <strong className="text-inkSoft font-medium">WhatsApp</strong> opens the WhatsApp app
                  (on your Mac or phone) straight into that guest&apos;s chat with the message typed in -
                  just press Enter to send. <strong className="text-inkSoft font-medium">Email</strong> opens
                  your mail app with the same message. Buttons turn grey once opened, so you can see who is
                  done. If the app doesn&apos;t open, use <em>web</em> for WhatsApp Web instead.
                  {needsRoom && !roomsRevealed && (
                    <span className="block mt-1 text-maroon">
                      Room details are still hidden on the website. Turn on &ldquo;Reveal room details to
                      guests&rdquo; above so guests also see their room when they sign in.
                    </span>
                  )}
                  <span className="block mt-1">
                    {[
                      `${selectedGuests.filter((r) => r.phone).length} with a phone`,
                      `${selectedGuests.filter((r) => !r.phone && r.email).length} with email only`,
                      `${selectedGuests.filter((r) => sentIds.has(r.id)).length} opened so far`,
                    ].join(" · ")}
                  </span>
                </div>
                {queue.length > 0 && (
                  <div className="mb-4 px-4 py-4 bg-creamCard border border-[#2E7D5B]/40 rounded-sm">
                    <div className="flex flex-wrap items-center gap-3">
                      {nextGuest ? (
                        <>
                          <a
                            href={nextLink}
                            onClick={(e) => openAndTick(e, nextGuest.id, sendNumber(nextGuest) || nextGuest.email || "picked in WhatsApp")}
                            autoFocus
                            className="px-5 py-3 bg-[#2E7D5B] text-cream rounded-[2px] text-[14px] tracking-[.12em] uppercase no-underline"
                          >
                            Open next guest
                          </a>
                          <span className="text-[15.5px] text-inkSoft">
                            Next: <strong className="font-medium">{nextGuest.name}</strong>
                            <span className="text-inkMuted">
                              {" "}
                              {sendNumber(nextGuest)
                                ? `(WhatsApp ${sendNumber(nextGuest)})`
                                : nextGuest.email
                                  ? "(email)"
                                  : "(no number on file - WhatsApp opens for you to pick the contact)"}
                            </span>
                          </span>
                          <a
                            href={whatsappLink(null, messageDraft, nextGuest)}
                            onClick={(e) => openAndTick(e, nextGuest.id, "picked in WhatsApp")}
                            title="Open WhatsApp with the message typed in, and choose the contact yourself"
                            className="px-3 py-1.5 bg-transparent border border-[#2E7D5B] text-[#2E7D5B] rounded-[2px] text-[12.5px] tracking-[.1em] uppercase no-underline"
                          >
                            Pick contact
                          </a>
                          <button
                            onClick={() => skipGuest(nextGuest.id)}
                            className="px-3 py-1.5 bg-transparent border border-borderInput rounded-[2px] text-inkSoft text-[12.5px] tracking-[.1em] uppercase cursor-pointer"
                          >
                            Skip
                          </button>
                        </>
                      ) : (
                        <span className="text-[15.5px] text-[#2E7D5B] font-medium">All done ✓</span>
                      )}
                      <span className="ml-auto text-[14.5px] text-inkMuted">
                        {queueDone} of {queue.length} done
                        {queueDone > 0 && (
                          <button
                            onClick={restartQueue}
                            className="ml-3 bg-transparent border-none p-0 text-[13px] text-inkMuted underline cursor-pointer"
                          >
                            start over
                          </button>
                        )}
                      </span>
                    </div>
                    {lastOpenedId !== null && sentIds.has(lastOpenedId) && (
                      <div className="mt-2 text-[13.5px] text-inkMuted">
                        Last opened: {rows.find((x) => x.id === lastOpenedId)?.name}.{" "}
                        <button
                          onClick={() => {
                            unmarkOpened(lastOpenedId);
                            setLastOpenedId(null);
                          }}
                          className="bg-transparent border-none p-0 text-[13.5px] text-maroon underline cursor-pointer"
                        >
                          Didn&apos;t go through? Undo
                        </button>{" "}
                        - then try <em>Pick contact</em> or <em>Other number</em> for them below.
                      </div>
                    )}
                    <div className="mt-2.5 h-1.5 bg-border rounded-full overflow-hidden">
                      <div
                        className="h-full bg-[#2E7D5B] transition-all"
                        style={{ width: `${(queueDone / queue.length) * 100}%` }}
                      />
                    </div>
                    <div className="mt-2.5 text-[13.5px] text-inkMuted">
                      Click <strong className="text-inkSoft font-medium">Open next guest</strong>, press Enter in
                      WhatsApp to send, then come back here (⌘ + Tab on a Mac) and press Enter again for the next
                      guest - the button stays selected, so you don&apos;t need the mouse.
                    </div>
                  </div>
                )}
                <div className="flex flex-col gap-2">
                  {selectedGuests.map((r) => (
                    <div
                      key={r.id}
                      className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 px-3 py-2 bg-creamCard rounded-sm text-[14.5px] text-inkSoft"
                    >
                      <span className="min-w-[180px] flex-1">
                        {sentIds.has(r.id) && (
                          <span className="text-[#2E7D5B]" title={sentAt[r.id] ? `Sent ${new Date(sentAt[r.id]).toLocaleString()}` : undefined}>
                            ✓{" "}
                          </span>
                        )}
                        {skippedIds.has(r.id) && !sentIds.has(r.id) && <span className="text-inkMuted">skipped · </span>}
                        {r.name}
                        {sentIds.has(r.id) && sentAt[r.id] && (
                          <span className="ml-2 text-[12.5px] text-inkMuted">
                            sent {new Date(sentAt[r.id]).toLocaleDateString(undefined, { day: "numeric", month: "short" })}
                          </span>
                        )}
                        {(sentIds.has(r.id) || skippedIds.has(r.id)) && (
                          <button
                            onClick={() => unmarkOpened(r.id)}
                            title="Not actually sent? Clear the tick and put them back in the queue"
                            className="ml-2 bg-transparent border-none p-0 text-[12.5px] text-maroon underline cursor-pointer"
                          >
                            undo ✓
                          </button>
                        )}
                        {altPhones[r.id] ? (
                          <span className="text-inkMuted"> — sending to {altPhones[r.id]}</span>
                        ) : (
                          !r.phone && !r.email && <span className="text-inkMuted"> — no phone or email on file</span>
                        )}
                      </span>
                      {needsRoom && !r.room?.number ? (
                        <span className="px-3 py-1.5 text-[12.5px] tracking-[.1em] uppercase text-inkMuted">No room yet</span>
                      ) : altEditing === r.id ? (
                        <span className="flex flex-wrap items-center gap-2">
                          <input
                            value={altDraft}
                            onChange={(e) => setAltDraft(e.target.value)}
                            onKeyDown={(e) => e.key === "Enter" && useAlt(r.id)}
                            placeholder="+91 98765 43210"
                            autoFocus
                            className="w-[170px] px-2 py-1 border border-borderInput rounded-[2px] bg-white text-ink text-[14px]"
                          />
                          <button
                            onClick={() => useAlt(r.id)}
                            className="px-2.5 py-1 bg-[#2E7D5B] text-cream border-none rounded-[2px] text-[12px] tracking-[.08em] uppercase cursor-pointer"
                          >
                            Use
                          </button>
                          <button
                            onClick={() => saveAltAsPhone(r.id)}
                            disabled={altSaving || !altDraft.trim()}
                            title="Use this number and save it as their phone number"
                            className="px-2.5 py-1 bg-transparent border border-[#2E7D5B] text-[#2E7D5B] rounded-[2px] text-[12px] tracking-[.08em] uppercase cursor-pointer disabled:opacity-50"
                          >
                            {altSaving ? "Saving…" : "Use & save"}
                          </button>
                          <button
                            onClick={() => setAltEditing(null)}
                            className="bg-transparent border-none p-0 text-[12px] text-inkMuted underline cursor-pointer"
                          >
                            cancel
                          </button>
                        </span>
                      ) : (
                        <span className="flex flex-wrap items-center gap-2">
                          {sendNumber(r) && (
                            <>
                              <a
                                href={whatsappLink(sendNumber(r), messageDraft, r)}
                                onClick={(e) => openAndTick(e, r.id, sendNumber(r) || undefined)}
                                className={`px-3 py-1.5 text-cream border-none rounded-[2px] text-[12.5px] tracking-[.1em] uppercase no-underline ${
                                  sentIds.has(r.id) ? "bg-[#9AA89F]" : "bg-[#2E7D5B]"
                                }`}
                              >
                                WhatsApp
                              </a>
                              <a
                                href={whatsappWebLink(sendNumber(r), messageDraft, r)}
                                onClick={(e) => openAndTick(e, r.id, sendNumber(r) || undefined)}
                                target="_blank"
                                rel="noreferrer"
                                title="Open in WhatsApp Web instead"
                                className="text-[12px] text-inkMuted underline"
                              >
                                web
                              </a>
                            </>
                          )}
                          <a
                            href={whatsappLink(null, messageDraft, r)}
                            onClick={(e) => openAndTick(e, r.id, "picked in WhatsApp")}
                            title="Open WhatsApp with the message typed in, and choose the contact yourself"
                            className="px-2.5 py-1.5 bg-transparent border border-[#2E7D5B] text-[#2E7D5B] rounded-[2px] text-[12px] tracking-[.08em] uppercase no-underline"
                          >
                            Pick contact
                          </a>
                          <button
                            onClick={() => startAlt(r)}
                            title="Send to a different number"
                            className="px-2.5 py-1.5 bg-transparent border border-borderInput text-inkSoft rounded-[2px] text-[12px] tracking-[.08em] uppercase cursor-pointer"
                          >
                            {altPhones[r.id] ? "Change number" : "Other number"}
                          </button>
                          {!sentIds.has(r.id) && (
                            <button
                              onClick={() => markOpened(r.id, "marked by hand")}
                              title="Tick this guest as sent (e.g. you messaged them another way)"
                              className="px-2.5 py-1.5 bg-transparent border border-[#2E7D5B] text-[#2E7D5B] rounded-[2px] text-[12px] tracking-[.08em] uppercase cursor-pointer"
                            >
                              ✓ Mark sent
                            </button>
                          )}
                          {r.email && (
                            <a
                              href={emailLink(r.email, emailSubject(messageType, messageEvent), messageDraft, r)}
                              onClick={(e) => openAndTick(e, r.id, r.email || undefined)}
                              className="px-3 py-1.5 bg-transparent border border-maroon text-maroon rounded-[2px] text-[12.5px] tracking-[.1em] uppercase no-underline"
                            >
                              Email
                            </a>
                          )}
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </Collapsible>

          <div className="flex gap-3 flex-wrap items-center mb-4">
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, group, city, code"
              className="flex-1 min-w-[220px] px-[13px] py-[11px] border border-borderInput rounded-[2px] bg-creamCard text-ink"
            />
            <select
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              className="p-[11px] border border-borderInput rounded-[2px] bg-creamCard text-ink"
            >
              <option value="all">All guests</option>
              <option value="attending">Attending (any Yes)</option>
              <option value="notComing">Not coming</option>
              <option value="answered">Answered</option>
              <option value="waiting">Not answered</option>
              <option value="room">Has a room</option>
              <option value="dj">DJ Night list</option>
            </select>
            <button
              onClick={copyCodes}
              className="px-[18px] py-[11px] bg-transparent border border-maroon rounded-[2px] text-maroon text-sm tracking-[.16em] uppercase cursor-pointer"
            >
              {copied ? "Copied" : "Copy name + code"}
            </button>
            <a
              href="/api/admin/export"
              className="px-[18px] py-[11px] bg-maroon text-cream border-none rounded-[2px] text-sm tracking-[.16em] uppercase no-underline"
            >
              Export CSV
            </a>
          </div>

          <div className="mb-4 px-4 py-3.5 bg-parchment border border-border rounded-sm text-[15.5px] text-inkMuted leading-relaxed">
            Every guest&apos;s invite code sits in the <strong className="text-maroon font-medium">Code</strong>{" "}
            column below. <strong className="text-maroon font-medium">Copy name + code</strong> puts the whole
            list on your clipboard. <strong className="text-maroon font-medium">Export CSV</strong> downloads
            every guest with their code, events, and answers so far. Set a room number below to make it appear
            on that guest&apos;s page immediately. For guests who replied outside the site (phone,
            WhatsApp, in person), click their dot in an event column to cycle it through{" "}
            <strong className="text-maroon font-medium">pending → yes → no</strong> on their behalf.
          </div>

          <div className="overflow-x-auto border border-border rounded-sm bg-creamCard">
            <div
              className="grid text-sm tracking-[.14em] uppercase text-inkMuted bg-parchment border-b border-border"
              style={{ gridTemplateColumns: "32px 200px 90px 140px 170px repeat(7,44px) 150px 80px 70px", minWidth: 1322 }}
            >
              <div className="px-1.5 py-2.5" />
              <div className="px-3.5 py-2.5">Guest</div>
              <div className="px-3.5 py-2.5">Code</div>
              <div className="px-3.5 py-2.5">Group</div>
              <div className="px-3.5 py-2.5">Contact</div>
              {EVENT_KEYS.map((key) => (
                <div key={key} className="py-2.5 text-center" title={EVENT_MAP[key].name}>
                  {EVENT_SHORT[key]}
                </div>
              ))}
              <div className="px-3.5 py-2.5">Room</div>
              <div className="px-3.5 py-2.5">DJ Night</div>
              <div className="px-3.5 py-2.5">Details</div>
            </div>
            {shown.map((r) => (
              <div key={r.id}>
                <div
                  className={`grid border-b border-[#F0E4D0] text-[15.5px] text-inkSoft items-center ${
                    notComing(r) ? "opacity-45 bg-[#F3EEE6]" : ""
                  }`}
                  style={{ gridTemplateColumns: "32px 200px 90px 140px 170px repeat(7,44px) 150px 80px 70px", minWidth: 1322 }}
                  title={notComing(r) ? "Not coming to any event" : undefined}
                >
                  <div className="px-1.5 py-2.5 flex justify-center">
                    <input
                      type="checkbox"
                      checked={selectedIds.has(r.id)}
                      onChange={() => toggleSelected(r.id)}
                      aria-label={`Select ${r.name}`}
                    />
                  </div>
                  <div className="px-3.5 py-2.5">
                    {r.name}
                    <div className="text-[14.5px] text-inkMuted">
                      {notComing(r) ? "Not coming" : r.city || "—"}
                    </div>
                  </div>
                  <div className="px-3.5 py-2.5 font-mono tracking-[.1em] text-maroon">{r.code}</div>
                  <div className="px-3.5 py-2.5 text-[15.5px] text-inkMuted">{r.group || "—"}</div>
                  <div className="px-3.5 py-2.5 text-[14.5px] text-inkMuted leading-snug">
                    <div className="flex items-center gap-1.5">
                      <span>{r.phone || "—"}</span>
                      {r.phone && !(needsRoom && !r.room?.number) && (
                        <a
                          href={whatsappLink(r.phone, messageDraft, r)}
                          onClick={(e) => openAndTick(e, r.id, r.phone || undefined)}
                          title={`Send ${r.name} a WhatsApp message`}
                          className="shrink-0 text-[12px] tracking-[.06em] uppercase text-[#2E7D5B] border-none no-underline"
                        >
                          {sentIds.has(r.id) ? "Remind ✓" : "Remind"}
                        </a>
                      )}
                    </div>
                    <div className="truncate">{r.email || "—"}</div>
                  </div>
                  {EVENT_KEYS.map((key) => {
                    if (!r.invited.includes(key)) {
                      return (
                        <div key={key} className="text-center" style={{ color: "rgba(55,42,32,.35)" }}>
                          –
                        </div>
                      );
                    }
                    const answer = r.events[key];
                    const label =
                      answer === "yes" ? "Yes" : answer === "no" ? "No" : "Pending";
                    return (
                      <button
                        key={key}
                        onClick={() => cycleEventAnswer(r, key)}
                        className="flex justify-center items-center bg-transparent border-none cursor-pointer p-2"
                        title={`${EVENT_MAP[key].name}: ${label} — click to change (records the RSVP on their behalf)`}
                      >
                        <span
                          className="inline-block rounded-full"
                          style={{
                            width: 10,
                            height: 10,
                            background: answer === "yes" ? "#4E7A3A" : answer === "no" ? "#8A3B2A" : "transparent",
                            border: answer ? "none" : "1.5px solid #C9AE80",
                          }}
                        />
                      </button>
                    );
                  })}
                  <div className="px-3.5 py-2.5">
                    {editingRoom === r.id ? (
                      <div className="flex flex-col gap-1">
                        <input
                          value={roomDraft.number}
                          onChange={(e) => setRoomDraft((d) => ({ ...d, number: e.target.value }))}
                          placeholder="Room #"
                          className="px-2 py-1 border border-borderInput rounded-[2px] text-[13px]"
                        />
                        <input
                          value={roomDraft.roomType}
                          onChange={(e) => setRoomDraft((d) => ({ ...d, roomType: e.target.value }))}
                          placeholder="Type"
                          className="px-2 py-1 border border-borderInput rounded-[2px] text-[13px]"
                        />
                        <div className="flex gap-1">
                          <button
                            onClick={() => saveRoom(r.id)}
                            className="px-2 py-1 bg-maroon text-cream text-[12px] rounded-[2px] border-none cursor-pointer"
                          >
                            Save
                          </button>
                          <button
                            onClick={() => setEditingRoom(null)}
                            className="px-2 py-1 bg-transparent border border-borderInput text-[12px] rounded-[2px] cursor-pointer"
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    ) : (
                      <button
                        onClick={() => startEditRoom(r)}
                        className="text-left bg-transparent border-none cursor-pointer text-[15.5px] text-inkSoft p-0 underline decoration-dotted"
                      >
                        {r.room ? `${r.room.number} · ${r.room.type.slice(0, 18)}` : "Add room"}
                      </button>
                    )}
                  </div>
                  <div className="px-3.5 py-2.5">
                    <button
                      onClick={() => toggleDj(r)}
                      className="px-2.5 py-1.5 rounded-[2px] border text-[13px] tracking-[.1em] uppercase cursor-pointer"
                      style={{
                        borderColor: r.djOn ? "#443078" : "#C9AE80",
                        background: r.djOn ? "#443078" : "transparent",
                        color: r.djOn ? "#FBF4EA" : "#3B2B21",
                      }}
                    >
                      {r.djOn ? "On list" : "Add"}
                    </button>
                  </div>
                  <div className="px-3.5 py-2.5">
                    <button
                      onClick={() => setExpanded((id) => (id === r.id ? null : r.id))}
                      className="text-left bg-transparent border-none cursor-pointer text-[13.5px] tracking-[.1em] uppercase text-maroon p-0 underline decoration-dotted"
                    >
                      {expanded === r.id ? "Hide" : "View"}
                    </button>
                  </div>
                </div>
                {expanded === r.id && (
                  <div className="border-b border-[#F0E4D0] bg-parchment px-5 py-4 text-[15px] text-inkSoft">
                    <div
                      className="grid gap-4"
                      style={{ gridTemplateColumns: "repeat(auto-fit,minmax(180px,1fr))" }}
                    >
                      <div>
                        <div className="text-sm tracking-[.14em] uppercase text-inkMuted mb-1">Meal</div>
                        <div>{r.meal || "—"}</div>
                      </div>
                      <div>
                        <div className="text-sm tracking-[.14em] uppercase text-inkMuted mb-1">Arrival</div>
                        <div>{r.arrival || "—"}</div>
                      </div>
                      <div>
                        <div className="text-sm tracking-[.14em] uppercase text-inkMuted mb-1">Departure</div>
                        <div>{r.departure || "—"}</div>
                      </div>
                      <div>
                        <div className="text-sm tracking-[.14em] uppercase text-inkMuted mb-1">Travel help</div>
                        <div>{r.transport || "—"}</div>
                      </div>
                      <div>
                        <div className="text-sm tracking-[.14em] uppercase text-inkMuted mb-1">Submitted</div>
                        <div>{r.submittedAt ? new Date(r.submittedAt).toLocaleDateString() : "—"}</div>
                      </div>
                    </div>
                    {r.message && (
                      <div className="mt-3.5 pt-3.5 border-t border-border">
                        <div className="text-sm tracking-[.14em] uppercase text-inkMuted mb-1">Message</div>
                        <div className="leading-relaxed">{r.message}</div>
                      </div>
                    )}
                    <div className="mt-3.5 pt-3.5 border-t border-border">
                      <button
                        onClick={() => removeGuest(r)}
                        disabled={removingId === r.id}
                        className="px-3 py-1.5 bg-transparent border border-maroonHover rounded-[2px] text-maroonHover text-[12.5px] tracking-[.1em] uppercase cursor-pointer disabled:opacity-60"
                      >
                        {removingId === r.id ? "Removing…" : "Remove guest"}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
          <div className="mt-3.5 text-[15.5px] text-inkMuted">
            {shown.length} of {rows.length} guests · {rows.filter(attending).length} attending ·{" "}
            {rows.filter(notComing).length} not coming (greyed out at the end)
          </div>
        </div>
      )}
    </AdminGate>
  );
}
