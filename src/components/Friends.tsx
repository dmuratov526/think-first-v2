"use client";

import { useState } from "react";
import { Chevron, Link as LinkIcon, Plus } from "@/components/icons";
import * as A from "@/lib/thinkfirst/actions";
import { TF } from "@/lib/thinkfirst/config";
import { doneToday, friendStreak, friendWeekXp, NUDGE_PRESETS, SEED_FRIENDS, sharedStreak } from "@/lib/thinkfirst/friends/sim";
import { dispatch } from "@/lib/thinkfirst/store";
import { localDate, weekStart } from "@/lib/thinkfirst/time";
import type { Friend, TFState } from "@/lib/thinkfirst/types";

type Props = { tf: TFState; now: number; toast: (text: string) => void; weekXp: number; Ticks: (p: { value: number; total: number; count?: number; label: string }) => React.ReactNode };

type Sheet = { kind: "friend"; id: string } | { kind: "pickStreak" } | { kind: "pickQuest" } | { kind: "add" } | null;

const days = (n: number) => `${n} ${n === 1 ? "day" : "days"}`;

export default function Friends({ tf, now, toast, weekXp, Ticks }: Props) {
  const [sheet, setSheet] = useState<Sheet>(null);
  const [search, setSearch] = useState("");
  const today = localDate(now);
  const active = tf.friends.filter((f) => !f.blocked);
  const byId = (id: string) => tf.friends.find((f) => f.id === id);
  const streakFriends = tf.friendStreakIds.map(byId).filter((f): f is Friend => !!f && !f.blocked);
  const openSlots = TF.friends.MAX_FRIEND_STREAKS - streakFriends.length;
  const quest = A.questProgress(tf, now);
  const questSum = quest.mine + quest.theirs;

  const board = [
    ...active.filter((f) => f.visibility === "board").map((f) => ({ id: f.id, name: f.name, xp: friendWeekXp(f, today), me: false })),
    ...(tf.settings.showOnBoards ? [{ id: "me", name: "You", xp: weekXp, me: true }] : []),
  ].sort((a, b) => b.xp - a.xp || Number(b.me) - Number(a.me));

  const activity = A.friendActivity(tf, now).slice(0, 5);

  function when(date: string): string {
    if (date === today) return "Today";
    const d = new Date(`${date}T12:00:00`);
    return d.toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric" });
  }

  function close() {
    setSheet(null);
    setSearch("");
  }

  function streakLine(f: Friend): string {
    const state = doneToday(f, tf.days, today);
    if (state === "both") return "You both tried today";
    if (state === "neither") return "Neither of you yet today";
    return A.dayOf(tf, today).streakCredit ? `Waiting on ${f.name}` : `${f.name} is in, your turn`;
  }

  function nudge(f: Friend, preset: number) {
    dispatch((s, n) => A.sendNudge(s, n, f.id, preset));
    toast(`Nudge sent to ${f.name}`);
    close();
  }

  function copyInvite() {
    const link = "https://thinkfirst.example/invite/you";
    void navigator.clipboard?.writeText(link).catch(() => {});
    toast("Invite link copied");
  }

  const friend = sheet?.kind === "friend" ? byId(sheet.id) : undefined;
  const notInStreak = active.filter((f) => !tf.friendStreakIds.includes(f.id));
  const q = search.trim().toLowerCase();
  const addable = SEED_FRIENDS.filter((f) => !active.some((x) => x.id === f.id) && (!q || f.name.toLowerCase().includes(q)));

  return (
    <>
      <h1 className="page">Friends</h1>
      <p className="lead">Friends see your streak, XP and level, never your questions or guesses.</p>

      {active.length === 0 ? (
        <div className="card todo">
          <div className="todo-tag"><b>Thinking is better together</b></div>
          <h3>Invite a friend to keep a streak together</h3>
          <p>On your own this week: {quest.mine} of {TF.friends.QUEST_DEFAULT_TARGET} tries.</p>
          <button className="btn soft" onClick={copyInvite}>Copy invite link</button>
        </div>
      ) : (
        <>
          <h2 className="label">Friend streaks</h2>
          <div className="card board">
            {streakFriends.map((f) => {
              const n = sharedStreak(f, tf.days, today, tf.friendStreakStart[f.id] ?? tf.installedOn);
              return (
                <button key={f.id} className="brow" style={{ width: "100%", textAlign: "left" }} onClick={() => setSheet({ kind: "friend", id: f.id })} aria-label={`${f.name}, ${days(n)} together, ${streakLine(f)}`}>
                  <span className="rank" />
                  <span className="avatar">{f.name[0]}</span>
                  <span className="who"><b>{f.name}</b><small>{streakLine(f)}</small></span>
                  <span className="score"><b>{days(n)}</b><small>{A.canNudge(tf, now, f.id) ? "Nudge" : "Nudged"}</small></span>
                </button>
              );
            })}
            {openSlots > 0 && notInStreak.length > 0 && (
              <button className="brow" style={{ width: "100%", textAlign: "left" }} onClick={() => setSheet({ kind: "pickStreak" })}>
                <span className="rank" />
                <span className="avatar"><Plus size={18} /></span>
                <span className="who"><b>Start a streak</b><small>{openSlots} of {TF.friends.MAX_FRIEND_STREAKS} slots open</small></span>
                <span className="score" />
              </button>
            )}
          </div>

          <h2 className="label">Friend Quest</h2>
          <div className="card together">
            <div className="card-head"><b>You + {quest.friendName ?? "a friend"}</b><span className="muted">{Math.min(questSum, quest.target)} of {quest.target}</span></div>
            <Ticks value={questSum} total={quest.target} count={30} label={`${Math.min(questSum, quest.target)} of ${quest.target} tries`} />
            <div className="split"><span>You: {quest.mine}</span><span>{quest.friendName}: {quest.theirs}</span></div>
            <p className="note">
              {quest.done
                ? `Quest complete! +${TF.xp.QUEST_BONUS} XP and a freeze.`
                : `You + ${quest.friendName}: ${questSum} / ${quest.target} tries, ${quest.daysLeft === 0 ? "last day" : `${days(quest.daysLeft)} left`}. Done earns +${TF.xp.QUEST_BONUS} XP and a freeze.`}
            </p>
            {!quest.done && active.length > 1 && <button className="btn text" onClick={() => setSheet({ kind: "pickQuest" })}>Change friend</button>}
          </div>
        </>
      )}

      <h2 className="label">This week</h2>
      <div className="card board">
        {board.map((r, i) => (
          <div key={r.id} className={`brow ${r.me ? "me" : ""}`}>
            <span className="rank">{i + 1}</span>
            <span className="avatar">{r.name[0]}</span>
            <span className="who"><b>{r.name}</b>{i < 3 && <small>Top 3</small>}</span>
            <span className="score"><b>{r.xp} XP</b></span>
          </div>
        ))}
      </div>
      <p className="fine">
        Ranked by XP this week, resets Monday {weekStart(today) === today ? "today" : "at midnight"}.{" "}
        {tf.settings.showOnBoards ? "You can hide yourself and keep your friend streaks." : "You are hidden from the board."}{" "}
        Friends are sample data in this prototype.
      </p>
      <div className="card rows">
        <button className="link" role="switch" aria-checked={tf.settings.showOnBoards} onClick={() => dispatch((s, n) => A.updateSettings(s, n, { showOnBoards: !s.settings.showOnBoards }))}>
          <span><b>Show me on the board</b><small>Your friend streaks stay either way</small></span>
          <span className="muted-n">{tf.settings.showOnBoards ? "On" : "Off"}</span>
        </button>
      </div>

      {activity.length > 0 && (
        <>
          <h2 className="label">Activity</h2>
          <div className="card rows">
            {activity.map((a) => {
              const sent = tf.highFives.includes(a.id);
              return (
                <button key={a.id} className="link" disabled={sent} onClick={() => { dispatch((s, n) => A.highFive(s, n, a.id)); toast(`High five sent to ${a.name}`); }}>
                  <span><b>{a.name} hit a {a.n}-day streak</b><small>{when(a.date)}</small></span>
                  <span className="muted-n">{sent ? "Sent" : "High five"}</span>
                </button>
              );
            })}
          </div>
        </>
      )}

      <div className="pair">
        <button className="btn outline" onClick={() => setSheet({ kind: "add" })}>Add a friend</button>
        <button className="btn primary" onClick={copyInvite}>Invite a friend</button>
      </div>

      {friend && (
        <>
          <div className="dim" onClick={close} />
          <div className="actions" role="dialog" aria-label={friend.name}>
            <div className="group">
              <div className="cap">
                {friend.name}: {days(sharedStreak(friend, tf.days, today, tf.friendStreakStart[friend.id] ?? tf.installedOn))} together, their own streak {days(friendStreak(friend, today))}
              </div>
              {A.canNudge(tf, now, friend.id) ? (
                NUDGE_PRESETS.map((text, i) => (
                  <button key={text} className="row" onClick={() => nudge(friend, i)}>
                    <span><b>{text}</b><small>Send as a nudge</small></span>
                  </button>
                ))
              ) : (
                <div className="cap">You nudged {friend.name} today. One a day.</div>
              )}
              <button className="row" onClick={() => { dispatch((s) => A.removeFriend(s, friend.id, false)); toast(`${friend.name} removed`); close(); }}>
                <span><b>Remove {friend.name}</b><small>Ends your streak together</small></span>
              </button>
              <button className="row" onClick={() => { dispatch((s) => A.removeFriend(s, friend.id, true)); toast(`${friend.name} blocked`); close(); }}>
                <span><b>Block {friend.name}</b><small>They can&apos;t see you or nudge you</small></span>
              </button>
            </div>
            <button className="group cancel" onClick={close}>Cancel</button>
          </div>
        </>
      )}

      {(sheet?.kind === "pickStreak" || sheet?.kind === "pickQuest") && (
        <>
          <div className="dim" onClick={close} />
          <div className="actions" role="dialog" aria-label={sheet.kind === "pickStreak" ? "Start a streak" : "Quest friend"}>
            <div className="group">
              <div className="cap">{sheet.kind === "pickStreak" ? "Start a streak with" : "This week's quest with"}</div>
              {(sheet.kind === "pickStreak" ? notInStreak : active).map((f) => (
                <button
                  key={f.id}
                  className="row"
                  onClick={() => {
                    if (sheet.kind === "pickStreak") dispatch((s, n) => A.addFriendStreak(s, n, f.id));
                    else dispatch((s, n) => A.pickQuestFriend(s, n, f.id));
                    close();
                  }}
                >
                  <span className="avatar">{f.name[0]}</span>
                  <span><b>{f.name}</b><small>{days(friendStreak(f, today))} streak</small></span>
                  <Chevron />
                </button>
              ))}
            </div>
            <button className="group cancel" onClick={close}>Cancel</button>
          </div>
        </>
      )}

      {sheet?.kind === "add" && (
        <>
          <div className="dim" onClick={close} />
          <div className="sheet info" role="dialog" aria-label="Add a friend">
            <div className="grab" />
            <h2>Add a friend</h2>
            <form className="inline" onSubmit={(e) => e.preventDefault()}>
              <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search by username" aria-label="Search by username" autoComplete="off" />
            </form>
            <div className="card rows" style={{ marginTop: 12 }}>
              {addable.length === 0 ? (
                <div className="rule"><span><small>{q ? "No one by that name." : "Everyone here is already your friend."}</small></span></div>
              ) : (
                addable.map((f) => (
                  <button key={f.id} className="link" onClick={() => { dispatch((s) => A.addFriend(s, f.id)); toast(`${f.name} added`); close(); }}>
                    <span><b>{f.name}</b><small>@{f.name.toLowerCase()}</small></span>
                    <Plus size={18} />
                  </button>
                ))
              )}
              <button className="link" onClick={copyInvite}>
                <span><b>Copy invite link</b><small>Anyone with it can add you</small></span>
                <LinkIcon />
              </button>
            </div>
            <div className="card todo quiet" style={{ marginTop: 12, textAlign: "center" }} aria-label="QR code placeholder">
              <p>QR code goes here. No QR library in this prototype.</p>
            </div>
            <button className="btn primary" onClick={close}>Done</button>
          </div>
        </>
      )}
    </>
  );
}
