// lang=json
var data = """{"answer": 42}""";

// lang=regex
var pattern = @"^test$";

// lang=sql
var query = "SELECT 1";

// lang=xml
var xml = "<root/>";

// lang=html
var html = "<p>ok</p>";

// lang=css
var css = "p { color: red }";

/* language=js */
var script = "alert(1)";

// lang=json
data = @"[1, 2]";

// Escaped, interpolated and non-adjacent strings must not be injected.
// lang=json
var escaped = "{\"answer\": 42}";
// lang=sql
var interpolated = $"SELECT {data}";
// lang=html
// another comment
var unrelated = "<p>unrelated</p>";

// lang=json
return "true";
