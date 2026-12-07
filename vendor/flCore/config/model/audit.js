module.exports = {
    "entities": {
        "audit": {
            "table": "audit"
        }
    },
    "properties": {
        "id": {
            "entity": "audit",
            "column": "id",
            "type": "primary"
        },
        "entity": {
            "entity": "audit",
            "column": "entity"
        },
        "row_id": {
            "entity": "audit",
            "column": "row_id",
            "type": "int"
        },
        "property": {
            "entity": "audit",
            "column": "property"
        },
        "value": {
            "entity": "audit",
            "column": "value",
            "type": "text",
            "max_length": 65535
        },
        "previous_value": {
            "entity": "audit",
            "column": "previous_value",
            "type": "text",
            "max_length": 65535
        },
        "visibility": {
            "entity": "audit",
            "column": "visibility",
            "audit": true
        },
        "touched_at": {
            "entity": "audit",
            "column": "touched_at",
            "type": "datetime"
        },
        "touched_by": {
            "entity": "audit",
            "column": "touched_by",
            "type": "int"
        }
    },
    "audit": "audit"
}