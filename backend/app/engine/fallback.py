"""Isolated fallback allocation policy for when no remaining player can place a legal bid.

Supports 2 to 20 players. Admin can swap or extend the policy here without modifying
the core auction engine.
"""

from __future__ import annotations

from typing import Literal

from app.models.schemas import PlayerSlot

FallbackPolicyName = Literal["fewer_movies_then_alternate", "strict_alternate"]


def choose_fallback_recipient(
    *,
    policy: FallbackPolicyName,
    player_order: list[PlayerSlot],
    counts: dict[PlayerSlot, int],
    max_movies_per_player: int,
    next_index: int,
) -> tuple[PlayerSlot, int]:
    """Choose which non-full player receives the next free movie.

    Returns (recipient_slot, next_rotation_index).
    Guarantees no player ever exceeds `max_movies_per_player`.
    """
    eligible = [slot for slot in player_order if counts[slot] < max_movies_per_player]
    if not eligible:
        raise ValueError("All players already own the maximum number of movies")
    if len(eligible) == 1:
        slot = eligible[0]
        idx = player_order.index(slot)
        return slot, (idx + 1) % len(player_order)

    n = len(player_order)
    if policy == "strict_alternate":
        for offset in range(n):
            idx = (next_index + offset) % n
            candidate = player_order[idx]
            if counts[candidate] < max_movies_per_player:
                return candidate, (idx + 1) % n

    # Default policy: fewer_movies_then_alternate
    min_count = min(counts[slot] for slot in eligible)
    tied = {slot for slot in eligible if counts[slot] == min_count}
    for offset in range(n):
        idx = (next_index + offset) % n
        candidate = player_order[idx]
        if candidate in tied:
            return candidate, (idx + 1) % n

    # Unreachable fallback guard
    slot = eligible[0]
    return slot, (player_order.index(slot) + 1) % n


def allocate_remaining_movies_fallback(
    *,
    policy: FallbackPolicyName,
    initial_counts: dict[PlayerSlot, int],
    remaining_count: int,
    max_movies_per_player: int,
    starting_slot: PlayerSlot,
    player_order: list[PlayerSlot] | None = None,
) -> list[PlayerSlot]:
    """Produce an ordered list of recipients for all remaining movies across 2..20 players."""
    order = list(player_order) if player_order is not None else list(initial_counts.keys())
    counts = dict(initial_counts)
    recipients: list[PlayerSlot] = []
    next_idx = order.index(starting_slot) if starting_slot in order else 0

    for _ in range(remaining_count):
        recipient, next_idx = choose_fallback_recipient(
            policy=policy,
            player_order=order,
            counts=counts,
            max_movies_per_player=max_movies_per_player,
            next_index=next_idx,
        )
        recipients.append(recipient)
        counts[recipient] += 1

    return recipients
