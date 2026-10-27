use backend::routes::ApiDoc;
use utoipa::OpenApi;

#[test]
fn openapi_documents_auth_and_location_crud_routes() {
    let document = serde_json::to_value(ApiDoc::openapi()).expect("OpenAPI document serializes");
    let paths = document["paths"].as_object().expect("OpenAPI paths exist");

    for (path, method) in [
        ("/api/auth/register", "post"),
        ("/api/auth/login", "post"),
        ("/api/auth/logout", "post"),
        ("/api/session", "get"),
        ("/api/locations", "get"),
        ("/api/locations", "post"),
        ("/api/locations/{id}", "get"),
        ("/api/locations/{id}", "put"),
        ("/api/locations/{id}", "delete"),
        ("/api/budget", "get"),
        ("/api/budget", "put"),
        ("/api/budget", "delete"),
        ("/api/housing-option", "get"),
        ("/api/housing-option", "post"),
        ("/api/housing-option", "put"),
        ("/api/housing-option", "delete"),
    ] {
        assert!(
            paths.get(path).and_then(|item| item.get(method)).is_some(),
            "missing {method} {path} from OpenAPI document"
        );
    }

    assert_eq!(
        document["components"]["securitySchemes"]["bearer_auth"]["scheme"],
        "bearer"
    );
    assert_eq!(
        document["paths"]["/api/auth/logout"]["post"]["security"][0]["bearer_auth"],
        serde_json::json!([])
    );

    for method in ["get", "put", "delete"] {
        assert_eq!(
            document["paths"]["/api/budget"][method]["security"][0]["bearer_auth"],
            serde_json::json!([]),
            "{method} /api/budget must require bearer authentication"
        );
    }

    assert!(document["paths"]["/api/budget"]["get"]["parameters"].is_null());
}
