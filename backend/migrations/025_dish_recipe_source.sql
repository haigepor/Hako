-- Store only the public recipe identifier. Private cover and step assets remain separate.
ALTER TABLE dishes ADD COLUMN source_recipe_id varchar(80);
