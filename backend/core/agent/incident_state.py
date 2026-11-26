from __future__ import annotations

from typing import Any

from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from backend.db.models import IncidentEdge, IncidentEntity


class EntityNode(BaseModel):
    id: str
    type: str  # SERVICE | DEPLOY | ALERT | HYPOTHESIS | CLAIM
    ref: str
    attrs: dict[str, Any] = Field(default_factory=dict)


class EdgeLink(BaseModel):
    src_id: str
    dst_id: str
    relation: str  # depends_on | deployed_to | alerted_on | supports | contradicts
    attrs: dict[str, Any] = Field(default_factory=dict)


class IncidentGraphState(BaseModel):
    """Lightweight entity/edge incident state (Section 7.3) persisted in Postgres."""

    entities: dict[str, EntityNode] = Field(default_factory=dict)
    edges: list[EdgeLink] = Field(default_factory=list)

    def upsert_entity(self, entity_id: str, entity_type: str, ref: str, **attrs: Any) -> None:
        existing = self.entities.get(entity_id)
        if existing is None:
            self.entities[entity_id] = EntityNode(
                id=entity_id, type=entity_type, ref=ref, attrs=attrs
            )
        else:
            existing.attrs.update(attrs)

    def add_edge(self, src_id: str, dst_id: str, relation: str, **attrs: Any) -> None:
        for e in self.edges:
            if e.src_id == src_id and e.dst_id == dst_id and e.relation == relation:
                return
        self.edges.append(EdgeLink(src_id=src_id, dst_id=dst_id, relation=relation, attrs=attrs))

    def serialize_stage_slice(self, focus_ids: list[str] | None = None) -> str:
        """Serialize focus entities plus 1-hop neighbors as compact text for the LLM."""
        if not self.entities:
            return "No incident entities recorded yet."

        selected_ids: set[str] = set(focus_ids or list(self.entities.keys())[:5])
        for edge in self.edges:
            if edge.src_id in selected_ids or edge.dst_id in selected_ids:
                selected_ids.add(edge.src_id)
                selected_ids.add(edge.dst_id)

        lines = ["Entities:"]
        for eid in sorted(selected_ids):
            ent = self.entities.get(eid)
            if ent:
                lines.append(f"- [{ent.type}] {ent.id} ({ent.ref}): {ent.attrs}")
        lines.append("Edges:")
        for edge in self.edges:
            if edge.src_id in selected_ids and edge.dst_id in selected_ids:
                lines.append(f"- {edge.src_id} --{edge.relation}--> {edge.dst_id}")
        return "\n".join(lines)

    def persist(self, session: Session, run_id: str) -> None:
        for ent in self.entities.values():
            db_id = f"{run_id}:{ent.id}"
            if session.get(IncidentEntity, db_id) is None:
                session.add(
                    IncidentEntity(
                        id=db_id,
                        run_id=run_id,
                        type=ent.type,
                        ref=ent.ref,
                        attrs_json=ent.attrs,
                    )
                )
        for edge in self.edges:
            session.add(
                IncidentEdge(
                    run_id=run_id,
                    src_id=edge.src_id,
                    dst_id=edge.dst_id,
                    relation=edge.relation,
                    attrs_json=edge.attrs,
                )
            )
        session.commit()
