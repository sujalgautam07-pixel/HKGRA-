import os
import csv
from neo4j import GraphDatabase

# Connection credentials
NEO4J_URI = os.getenv("NEO4J_URI", "neo4j://127.0.0.1:7687")
NEO4J_USER = os.getenv("NEO4J_USER", "neo4j")
NEO4J_PASSWORD = os.getenv("NEO4J_PASSWORD", "123456789")
NEO4J_DATABASE = os.getenv("NEO4J_DATABASE", "neo4j")
NEO4J_DATABASE = os.getenv("NEO4J_DATABASE", "neo4j")

DATA_DIR = 'data'

def load_data(tx, query, batch):
    result = tx.run(query, batch=batch)
    return result.consume().counters

def create_constraints(session):
    print("Creating uniqueness constraints...")
    constraints = [
        "CREATE CONSTRAINT IF NOT EXISTS FOR (d:Disease) REQUIRE d.id IS UNIQUE",
        "CREATE CONSTRAINT IF NOT EXISTS FOR (s:Symptom) REQUIRE s.id IS UNIQUE",
        "CREATE CONSTRAINT IF NOT EXISTS FOR (m:Medication) REQUIRE m.id IS UNIQUE",
        "CREATE CONSTRAINT IF NOT EXISTS FOR (t:Treatment) REQUIRE t.id IS UNIQUE",
        "CREATE CONSTRAINT IF NOT EXISTS FOR (test:Test) REQUIRE test.id IS UNIQUE"
    ]
    for q in constraints:
        session.run(q)

def read_csv(filename):
    path = os.path.join(DATA_DIR, filename)
    if not os.path.exists(path):
        return []
    with open(path, 'r', encoding='utf-8') as f:
        reader = csv.DictReader(f)
        return list(reader)

def batch_list(data, batch_size=1000):
    for i in range(0, len(data), batch_size):
        yield data[i:i + batch_size]

def main():
    print(f"Connecting to Neo4j at {NEO4J_URI}...")
    driver = GraphDatabase.driver(NEO4J_URI, auth=(NEO4J_USER, NEO4J_PASSWORD))
    
    with driver.session(database=NEO4J_DATABASE) as session:
        create_constraints(session)
        
        # Define queries
        node_queries = {
            "nodes_disease.csv": """
                UNWIND $batch AS row
                MERGE (n:Disease {id: row.id})
                SET n.name = row.name, n.category = row.category, n.description = row.description
            """,
            "nodes_symptom.csv": """
                UNWIND $batch AS row
                MERGE (n:Symptom {id: row.id})
                SET n.name = row.name, n.description = row.description
            """,
            "nodes_medication.csv": """
                UNWIND $batch AS row
                MERGE (n:Medication {id: row.id})
                SET n.name = row.name, n.drug_class = row.drug_class, n.description = row.description
            """,
            "nodes_treatment.csv": """
                UNWIND $batch AS row
                MERGE (n:Treatment {id: row.id})
                SET n.name = row.name, n.description = row.description
            """,
            "nodes_test.csv": """
                UNWIND $batch AS row
                MERGE (n:Test {id: row.id})
                SET n.name = row.name, n.description = row.description
            """
        }
        
        rel_queries = {
            "rel_disease_symptom.csv": """
                UNWIND $batch AS row
                MATCH (d:Disease {id: row.disease_id})
                MATCH (s:Symptom {id: row.symptom_id})
                MERGE (d)-[:HAS_SYMPTOM]->(s)
            """,
            "rel_disease_treatment.csv": """
                UNWIND $batch AS row
                MATCH (d:Disease {id: row.disease_id})
                MATCH (t:Treatment {id: row.treatment_id})
                MERGE (d)-[:TREATED_BY]->(t)
            """,
            "rel_treatment_medication.csv": """
                UNWIND $batch AS row
                MATCH (t:Treatment {id: row.treatment_id})
                MATCH (m:Medication {id: row.medication_id})
                MERGE (t)-[:USES_MEDICATION]->(m)
            """,
            "rel_disease_test.csv": """
                UNWIND $batch AS row
                MATCH (d:Disease {id: row.disease_id})
                MATCH (t:Test {id: row.test_id})
                MERGE (d)-[:REQUIRES_TEST]->(t)
            """,
            "rel_medication_symptom.csv": """
                UNWIND $batch AS row
                MATCH (m:Medication {id: row.medication_id})
                MATCH (s:Symptom {id: row.symptom_id})
                MERGE (m)-[:HAS_SIDE_EFFECT]->(s)
            """
        }

        total_nodes = 0
        total_rels = 0

        print("Loading Nodes...")
        for filename, query in node_queries.items():
            data = read_csv(filename)
            if not data: continue
            nodes_created = 0
            for batch in batch_list(data):
                counters = session.execute_write(load_data, query, batch)
                nodes_created += counters.nodes_created
            print(f"  {filename}: {nodes_created} nodes created")
            total_nodes += nodes_created

        print("Loading Relationships...")
        for filename, query in rel_queries.items():
            data = read_csv(filename)
            if not data: continue
            rels_created = 0
            for batch in batch_list(data):
                counters = session.execute_write(load_data, query, batch)
                rels_created += counters.relationships_created
            print(f"  {filename}: {rels_created} relationships created")
            total_rels += rels_created

        print("=========================================")
        print("Summary of data loaded into Neo4j:")
        print(f"Total Nodes Created: {total_nodes}")
        print(f"Total Relationships Created: {total_rels}")
        print("=========================================")

    driver.close()

if __name__ == '__main__':
    main()
