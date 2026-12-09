import networkx as nx

from schemas.models import CheckResult, JourneyPlan, JourneyStep, OfficeType, Rule

_OFFICE_ORDER: dict[OfficeType, int] = {
    "registrar": 0,
    "grama_niladhari": 1,
    "divisional_secretariat": 2,
    "medical_centre": 2,
    "police_station": 2,
    "online": 3,
    "passport_office": 4,
    "dmt_office": 4,
}


def build_journey_plan(
    rules: list[Rule],
    checks: list[CheckResult],
) -> JourneyPlan:
    """Build a topologically ordered, office-grouped journey plan for failing rules.

    Detects prerequisite cycles and returns an explicit error state instead of a plan.
    """
    rules_by_id = {rule.id: rule for rule in rules}
    failing_ids = {
        check.rule_id
        for check in checks
        if check.result in ("blocker", "review") and check.rule_id in rules_by_id
    }

    if not failing_ids:
        return JourneyPlan(steps=[], trips_needed=0, error=None)

    graph: nx.DiGraph = nx.DiGraph()
    for rule_id in failing_ids:
        graph.add_node(rule_id)

    # Add prerequisite edges among failing rules (and detect cycles across referenced prerequisites).
    for rule_id in failing_ids:
        rule = rules_by_id[rule_id]
        for prereq_id in rule.prerequisites:
            if prereq_id in failing_ids:
                graph.add_edge(prereq_id, rule_id)

    if not nx.is_directed_acyclic_graph(graph):
        cycles = list(nx.simple_cycles(graph))
        cycle_desc = ", ".join(" -> ".join(c + [c[0]]) for c in cycles)
        return JourneyPlan(
            steps=[],
            trips_needed=0,
            error=f"Cycle detected in rule prerequisites: {cycle_desc}",
        )

    ordered_ids = list(
        nx.lexicographical_topological_sort(
            graph,
            key=lambda rid: (_OFFICE_ORDER.get(rules_by_id[rid].office_type, 99), rid),
        )
    )

    steps: list[JourneyStep] = []
    for rule_id in ordered_ids:
        rule = rules_by_id[rule_id]
        action_text = rule.action or f"Resolve: {rule.title}"
        prereqs = [p for p in rule.prerequisites if p in failing_ids]

        if steps and steps[-1].office_type == rule.office_type:
            prev = steps[-1]
            prev.rule_ids.append(rule_id)
            prev.action = f"{prev.action} {action_text}".strip()
            for p in prereqs:
                if p not in prev.prerequisites and p not in prev.rule_ids:
                    prev.prerequisites.append(p)
        else:
            steps.append(
                JourneyStep(
                    order=len(steps) + 1,
                    action=action_text,
                    office_type=rule.office_type,
                    rule_ids=[rule_id],
                    prerequisites=prereqs,
                )
            )

    trips_needed = sum(1 for step in steps if step.office_type != "online")
    return JourneyPlan(steps=steps, trips_needed=trips_needed, error=None)
