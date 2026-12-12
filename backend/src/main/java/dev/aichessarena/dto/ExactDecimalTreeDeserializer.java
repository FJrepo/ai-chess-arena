package dev.aichessarena.dto;

import tools.jackson.core.JsonParser;
import tools.jackson.databind.DeserializationContext;
import tools.jackson.databind.DeserializationFeature;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectReader;
import tools.jackson.databind.ValueDeserializer;
import tools.jackson.databind.json.JsonMapper;

/** Preserves JSON decimal literals from the request through budget validation and persistence. */
public class ExactDecimalTreeDeserializer extends ValueDeserializer<JsonNode> {

    // This reader consumes a single nested value. The outer request reader checks trailing tokens.
    private static final ObjectReader TREE = JsonMapper.shared().reader()
            .with(DeserializationFeature.USE_BIG_DECIMAL_FOR_FLOATS)
            .without(DeserializationFeature.FAIL_ON_TRAILING_TOKENS);

    @Override
    public JsonNode deserialize(JsonParser parser, DeserializationContext context) {
        return TREE.readTree(parser);
    }
}
