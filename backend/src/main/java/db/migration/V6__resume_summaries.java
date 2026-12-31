package db.migration;

import java.sql.SQLException;
import java.util.ArrayList;
import java.util.List;

import org.flywaydb.core.api.migration.BaseJavaMigration;
import org.flywaydb.core.api.migration.Context;
import tools.jackson.databind.json.JsonMapper;

/**
 * 用存储生成列维护列表摘要。已有简历、普通保存和旧工作区迁入都由数据库从同一行正文生成，
 * 避免应用双写及列表查询时重复解析包含照片的 JSON。
 *
 * @author Kevin2Leo
 */
public class V6__resume_summaries extends BaseJavaMigration {

    /** H2 测试库没有 MySQL 的 JSON 路径函数。 */
    private static final JsonMapper H2_MAPPER = JsonMapper.builder().build();

    /** {@inheritDoc} */
    @Override
    public void migrate(Context context) throws SQLException {
        var connection = context.getConnection();
        boolean h2 = "H2".equals(connection.getMetaData().getDatabaseProductName());
        try (var statement = connection.createStatement()) {
            if (h2) {
                statement.execute("CREATE ALIAS RESUME_FIELD FOR 'db.migration.V6__resume_summaries.readField'");
            }
            List<String> columns = new ArrayList<>();
            columns.add(column("title", "VARCHAR(100)", "title", h2));
            columns.add(column("note", "LONGTEXT", "note", h2));
            columns.add(column("name", "VARCHAR(100)", "basic.name", h2));
            columns.add(column("phone", "VARCHAR(100)", "basic.phone", h2));
            columns.add(column("email", "VARCHAR(100)", "basic.email", h2));
            columns.add(column("updated", "BIGINT", "updated", h2));
            columns.add(column("trash", "BOOLEAN", "trash", h2));
            if (h2) {
                for (String definition : columns) {
                    statement.execute("ALTER TABLE resumes ADD COLUMN " + definition);
                }
            } else {
                // MySQL 只执行一次表结构变更，避免为每个字段单独重建表。
                statement.execute("ALTER TABLE resumes ADD COLUMN " + String.join(", ADD COLUMN ", columns));
            }
        }
    }

    /** 所有列名和路径都是本迁移内的固定值，损坏的旧正文不阻塞其他简历迁移。 */
    private static String column(String name, String type, String path, boolean h2) {
        String expression = h2
                ? "RESUME_FIELD(payload, '" + path + "')"
                : "IF(JSON_VALID(payload), JSON_UNQUOTE(JSON_EXTRACT(payload, '$." + path + "')), NULL)";
        if ("trash".equals(name)) {
            expression = "CASE WHEN " + expression + " = 'true' THEN 1 ELSE 0 END";
        }
        return "summary_" + name + " " + type + " GENERATED ALWAYS AS (" + expression + ")"
                + (h2 ? "" : " STORED");
    }

    /**
     * H2 生成列使用的标量提取函数。
     *
     * @param payload 简历正文
     * @param path 固定字段路径
     * @return 对应的标量，缺失或损坏时为空
     */
    public static String readField(String payload, String path) {
        try {
            return H2_MAPPER.readTree(payload).at("/" + path.replace('.', '/')).asString(null);
        } catch (tools.jackson.core.JacksonException exception) {
            return null;
        }
    }
}
