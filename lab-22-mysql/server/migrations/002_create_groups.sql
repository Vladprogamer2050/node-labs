-- +up
CREATE TABLE IF NOT EXISTS groups_list (
  id INT NOT NULL AUTO_INCREMENT,
  name VARCHAR(20) NOT NULL,
  description VARCHAR(255) NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_groups_name (name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- The task 3 table may already exist without the description column.
SET @has_description := (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE()
    AND TABLE_NAME = 'groups_list'
    AND COLUMN_NAME = 'description'
);
SET @ddl := IF(
  @has_description = 0,
  'ALTER TABLE groups_list ADD COLUMN description VARCHAR(255) NULL AFTER name',
  'SELECT 1'
);
PREPARE stmt FROM @ddl;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

INSERT IGNORE INTO groups_list (name, description) VALUES
  ('478', 'Основная группа (вариант 7)'),
  ('477', 'Соседняя группа, курс 1-4'),
  ('476', 'Соседняя группа, курс 1-4');

-- +down
-- group_members (task 3) references groups_list, so the parent cannot be
-- dropped while foreign key checks are on. The child table is left intact and
-- becomes valid again when the migration is re-applied.
SET FOREIGN_KEY_CHECKS = 0;
DROP TABLE IF EXISTS groups_list;
SET FOREIGN_KEY_CHECKS = 1;
