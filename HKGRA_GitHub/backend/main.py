import os
from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from neo4j import GraphDatabase

app = FastAPI(title="Healthcare Knowledge Graph API")

# Setup CORS (configure ALLOWED_ORIGINS as comma-separated URLs in cloud deployment)
raw_origins = os.getenv("ALLOWED_ORIGINS", "*")
origins = [o.strip() for o in raw_origins.split(",") if o.strip()]
allow_all = "*" in origins

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"] if allow_all else origins,
    allow_credentials=not allow_all,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Neo4j connection
NEO4J_URI = os.getenv("NEO4J_URI", "neo4j://127.0.0.1:7687")
NEO4J_USER = os.getenv("NEO4J_USER", "neo4j")
NEO4J_PASSWORD = os.getenv("NEO4J_PASSWORD", "123456789")
NEO4J_DATABASE = os.getenv("NEO4J_DATABASE", "neo4j")

driver = GraphDatabase.driver(NEO4J_URI, auth=(NEO4J_USER, NEO4J_PASSWORD))

def get_db():
    return driver.session(database=NEO4J_DATABASE)

@app.on_event("shutdown")
def shutdown_event():
    driver.close()

@app.get("/")
def root():
    return {"service": "HKGRA Healthcare Knowledge Graph API", "status": "running"}

@app.get("/health")
def health_check():
    try:
        with get_db() as session:
            session.run("RETURN 1 AS ok").single()
        return {"status": "ok", "neo4j": "connected"}
    except Exception as exc:
        raise HTTPException(status_code=503, detail=f"Neo4j unavailable: {exc}")

@app.get("/api/disease/{name}")
def get_disease(name: str):
    query = """
    MATCH (d:Disease) WHERE toLower(d.name) = toLower($name)
    WITH d
    OPTIONAL MATCH (d)-[:HAS_SYMPTOM]->(s:Symptom)
    WITH d, collect(DISTINCT s) as symptoms
    OPTIONAL MATCH (d)-[:TREATED_BY]->(t:Treatment)
    WITH d, symptoms, collect(DISTINCT t) as treatments
    OPTIONAL MATCH (d)-[:TREATED_BY]->(:Treatment)-[:USES_MEDICATION]->(m:Medication)
    WITH d, symptoms, treatments, collect(DISTINCT m) as medications
    OPTIONAL MATCH (d)-[:REQUIRES_TEST]->(test:Test)
    RETURN d, symptoms, treatments, medications, collect(DISTINCT test) as tests
    """
    with get_db() as session:
        result = session.run(query, name=name).single()
        if not result:
            raise HTTPException(status_code=404, detail=f"Disease '{name}' not found")
        
        disease_node = result["d"]
        return {
            "disease": dict(disease_node),
            "symptoms": [dict(n) for n in result["symptoms"] if n],
            "treatments": [dict(n) for n in result["treatments"] if n],
            "medications": [dict(n) for n in result["medications"] if n],
            "tests": [dict(n) for n in result["tests"] if n]
        }

@app.get("/api/symptom/{name}")
def get_symptom(name: str):
    query = """
    MATCH (s:Symptom) WHERE toLower(s.name) = toLower($name)
    WITH s
    OPTIONAL MATCH (d:Disease)-[:HAS_SYMPTOM]->(s)
    WITH s, collect(DISTINCT d) as diseases
    OPTIONAL MATCH (m:Medication)-[:HAS_SIDE_EFFECT]->(s)
    RETURN s, diseases, collect(DISTINCT m) as medications
    """
    with get_db() as session:
        result = session.run(query, name=name).single()
        if not result:
            raise HTTPException(status_code=404, detail=f"Symptom '{name}' not found")
        
        symptom_node = result["s"]
        return {
            "symptom": dict(symptom_node),
            "diseases": [dict(n) for n in result["diseases"] if n],
            "medications_causing_side_effect": [dict(n) for n in result["medications"] if n]
        }

@app.get("/api/search")
def search_nodes(q: str = Query(..., min_length=2)):
    query_str = """
    MATCH (n) 
    WHERE (n:Disease OR n:Symptom OR n:Medication) AND toLower(n.name) CONTAINS toLower($q)
    RETURN labels(n)[0] as type, n.id as id, n.name as name
    LIMIT 50
    """
    with get_db() as session:
        result = session.run(query_str, q=q)
        records = [dict(record) for record in result]
        return {"results": records}

@app.get("/api/graph")
def get_graph():
    query = """
    MATCH (n)
    WITH collect(DISTINCT {id: n.id, label: n.name, group: labels(n)[0]}) as nodes
    MATCH (n)-[r]->(m)
    RETURN nodes, collect(DISTINCT {from: n.id, to: m.id, type: type(r)}) as edges
    """
    with get_db() as session:
        result = session.run(query).single()
        if not result:
            return {"nodes": [], "edges": []}
        return {
            "nodes": result["nodes"],
            "edges": result["edges"]
        }

@app.get("/api/symptoms")
def get_all_symptoms():
    query = """
    MATCH (s:Symptom)
    OPTIONAL MATCH (d:Disease)-[:HAS_SYMPTOM]->(s)
    RETURN s.id as id, s.name as name, count(DISTINCT d) as disease_count
    ORDER BY disease_count DESC, s.name ASC
    """
    with get_db() as session:
        result = session.run(query)
        return [{"id": r["id"], "name": r["name"], "count": r["disease_count"]} for r in result]

@app.post("/api/diagnose")
def diagnose_symptoms(payload: dict):
    symptom_names = payload.get("symptoms", [])
    if not symptom_names:
        return {"matches": []}
    
    query = """
    MATCH (d:Disease)-[:HAS_SYMPTOM]->(s:Symptom)
    WHERE toLower(s.name) IN [x IN $symptoms | toLower(x)]
    WITH d, collect(DISTINCT s.name) as matched_symptoms, count(DISTINCT s) as match_count
    MATCH (d)-[:HAS_SYMPTOM]->(all_s:Symptom)
    WITH d, matched_symptoms, match_count, collect(DISTINCT all_s.name) as total_symptoms, count(DISTINCT all_s) as total_count
    OPTIONAL MATCH (d)-[:TREATED_BY]->(t:Treatment)
    WITH d, matched_symptoms, match_count, total_symptoms, total_count, collect(DISTINCT t.name) as treatments
    OPTIONAL MATCH (d)-[:TREATED_BY]->(:Treatment)-[:USES_MEDICATION]->(m:Medication)
    RETURN d.id as id, d.name as name, d.description as description,
           matched_symptoms, match_count, total_symptoms, total_count,
           treatments, collect(DISTINCT m.name) as medications,
           round((toFloat(match_count) / toFloat(size($symptoms))) * 100, 1) as confidence_score
    ORDER BY match_count DESC, confidence_score DESC
    LIMIT 10
    """
    with get_db() as session:
        result = session.run(query, symptoms=symptom_names)
        records = [dict(r) for r in result]
        return {"matches": records}

@app.get("/api/analytics")
def get_analytics():
    with get_db() as session:
        # Node counts by type
        counts = session.run("""
            MATCH (n)
            RETURN labels(n)[0] as label, count(n) as count
            ORDER BY count DESC
        """)
        node_counts = {r["label"]: r["count"] for r in counts}

        # Total relationship count
        rel_count = session.run("MATCH ()-[r]->() RETURN count(r) as count").single()["count"]

        # Top 10 diseases by symptom count
        top_diseases = session.run("""
            MATCH (d:Disease)-[:HAS_SYMPTOM]->(s:Symptom)
            RETURN d.name as name, count(DISTINCT s) as symptom_count
            ORDER BY symptom_count DESC
            LIMIT 10
        """)
        top_diseases_list = [{"name": r["name"], "count": r["symptom_count"]} for r in top_diseases]

        # Top 10 most common symptoms (by disease count)
        top_symptoms = session.run("""
            MATCH (d:Disease)-[:HAS_SYMPTOM]->(s:Symptom)
            RETURN s.name as name, count(DISTINCT d) as disease_count
            ORDER BY disease_count DESC
            LIMIT 10
        """)
        top_symptoms_list = [{"name": r["name"], "count": r["disease_count"]} for r in top_symptoms]

        # Top 10 drugs with most side effects
        top_drugs = session.run("""
            MATCH (m:Medication)-[:HAS_SIDE_EFFECT]->(s:Symptom)
            RETURN m.name as name, count(DISTINCT s) as side_effect_count
            ORDER BY side_effect_count DESC
            LIMIT 10
        """)
        top_drugs_list = [{"name": r["name"], "count": r["side_effect_count"]} for r in top_drugs]

        return {
            "node_counts": node_counts,
            "total_relationships": rel_count,
            "top_diseases_by_symptoms": top_diseases_list,
            "top_symptoms_by_disease": top_symptoms_list,
            "top_drugs_by_side_effects": top_drugs_list
        }

@app.get("/api/compare")
def compare_diseases(d1: str, d2: str):
    query = """
    MATCH (d1:Disease) WHERE toLower(d1.name) = toLower($d1)
    MATCH (d2:Disease) WHERE toLower(d2.name) = toLower($d2)
    
    OPTIONAL MATCH (d1)-[:HAS_SYMPTOM]->(s1:Symptom)
    OPTIONAL MATCH (d2)-[:HAS_SYMPTOM]->(s2:Symptom)
    
    WITH d1, d2, collect(DISTINCT s1.name) as d1_symptoms, collect(DISTINCT s2.name) as d2_symptoms
    
    OPTIONAL MATCH (d1)-[:TREATED_BY]->(t1:Treatment)
    OPTIONAL MATCH (d2)-[:TREATED_BY]->(t2:Treatment)
    WITH d1, d2, d1_symptoms, d2_symptoms, collect(DISTINCT t1.name) as d1_treatments, collect(DISTINCT t2.name) as d2_treatments

    OPTIONAL MATCH (d1)-[:TREATED_BY]->(:Treatment)-[:USES_MEDICATION]->(m1:Medication)
    OPTIONAL MATCH (d2)-[:TREATED_BY]->(:Treatment)-[:USES_MEDICATION]->(m2:Medication)
    RETURN d1.name as d1_name, d1.description as d1_desc, d1_symptoms, d1_treatments, collect(DISTINCT m1.name) as d1_meds,
           d2.name as d2_name, d2.description as d2_desc, d2_symptoms, d2_treatments, collect(DISTINCT m2.name) as d2_meds
    """
    with get_db() as session:
        result = session.run(query, d1=d1, d2=d2).single()
        if not result:
            raise HTTPException(status_code=404, detail="One or both diseases not found")
        
        s1 = set(result["d1_symptoms"])
        s2 = set(result["d2_symptoms"])
        common_symptoms = list(s1.intersection(s2))
        d1_only_symptoms = list(s1 - s2)
        d2_only_symptoms = list(s2 - s1)
        
        return {
            "disease1": {
                "name": result["d1_name"],
                "description": result["d1_desc"],
                "symptoms": result["d1_symptoms"],
                "treatments": result["d1_treatments"],
                "medications": result["d1_meds"]
            },
            "disease2": {
                "name": result["d2_name"],
                "description": result["d2_desc"],
                "symptoms": result["d2_symptoms"],
                "treatments": result["d2_treatments"],
                "medications": result["d2_meds"]
            },
            "overlap": {
                "common_symptoms": common_symptoms,
                "d1_exclusive_symptoms": d1_only_symptoms,
                "d2_exclusive_symptoms": d2_only_symptoms,
                "jaccard_similarity": round(len(common_symptoms) / max(1, len(s1.union(s2))), 2)
            }
        }


