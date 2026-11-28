import { describe, test, expect } from 'vitest';
import { parseContractYaml, SchemaValidationError } from '../src/index.js';

function contractWithApi(apiYaml: string): string {
  return `
provides:
  api:
${apiYaml}
`;
}

describe('api entries', () => {
  test('test_ParseContractYaml_CrudEntry_KeepsEntityOperationAndPermission', () => {
    const contract = parseContractYaml(
      contractWithApi(`    - name: ListThings
      path: /api/things
      method: GET
      crud: { entity: Thing, operation: list }
      permission: thing.read`)
    );
    const [api] = contract.provides!.api!;
    expect(api.crud).toEqual({ entity: 'Thing', operation: 'list' });
    expect(api.permission).toBe('thing.read');
    expect(api.behavior).toBeUndefined();
  });

  test('test_ParseContractYaml_BehaviorEntry_KeepsBehaviorId', () => {
    const contract = parseContractYaml(
      contractWithApi(`    - name: Ping
      path: /api/ping
      behavior: system.ping`)
    );
    expect(contract.provides!.api![0].behavior).toBe('system.ping');
  });

  test('test_ParseContractYaml_NeitherCrudNorBehavior_Throws', () => {
    expect(() =>
      parseContractYaml(contractWithApi(`    - name: Nothing\n      path: /api/nothing`))
    ).toThrow(SchemaValidationError);
  });

  test('test_ParseContractYaml_BothCrudAndBehavior_Throws', () => {
    expect(() =>
      parseContractYaml(
        contractWithApi(`    - name: Both
      path: /api/both
      behavior: x.y
      crud: { entity: Thing, operation: list }`)
      )
    ).toThrow(SchemaValidationError);
  });

  test('test_ParseContractYaml_UnknownCrudOperation_Throws', () => {
    expect(() =>
      parseContractYaml(
        contractWithApi(`    - name: Odd
      path: /api/odd
      crud: { entity: Thing, operation: explode }`)
      )
    ).toThrow(SchemaValidationError);
  });
});

describe('field enum', () => {
  const yaml = (values: string) => `
provides:
  entities:
    - name: Item
      fields:
        - { name: id, type: uuid }
        - { name: state, type: string, enum: ${values} }
`;
  test('test_ParseContractYaml_Enum_IsKept', () => {
    const field = parseContractYaml(yaml('[a, b]')).provides!.entities![0].fields[1];
    expect(field.enum).toEqual(['a', 'b']);
  });
  test('test_ParseContractYaml_SingleValueEnum_IsRejected', () => {
    expect(() => parseContractYaml(yaml('[a]'))).toThrow(/at least two values/);
  });
});

describe('entity unique constraints', () => {
  const entityYaml = (unique: string) => `
provides:
  entities:
    - name: Pair
      fields:
        - { name: id, type: uuid }
        - { name: a, type: uuid }
        - { name: b, type: uuid }
      unique: ${unique}
`;

  test('test_ParseContractYaml_UniqueGroup_IsKept', () => {
    const contract = parseContractYaml(entityYaml('[[a, b]]'));
    expect(contract.provides!.entities![0].unique).toEqual([['a', 'b']]);
  });

  test('test_ParseContractYaml_SingleFieldGroup_IsRejected', () => {
    expect(() => parseContractYaml(entityYaml('[[a]]'))).toThrow(/at least two fields/);
  });
});
