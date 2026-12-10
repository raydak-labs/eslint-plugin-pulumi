import * as pulumi from "@pulumi/pulumi";

class Database extends pulumi.CustomResource {
  public readonly port!: pulumi.Output<number>;
  constructor(name: string) {
    super("test:index:Database", name, {});
  }
}

const db = new Database("db");
export const port = pulumi.interpolate`${db.port}`;
